import { UserInput } from '../whatsapp/types';
import { SessionData, sessionStore } from '../redis/session';
import { whatsappClient } from '../whatsapp/client';
import { prisma } from '../db/client';
import { State } from '../conversation/states';
import { t, type Language } from '../locales';
import { itemRowId, pageLabel, paginateRows, parseItemId, parsePageId } from './list-pagination';

export const PROMOS_PAGE_PREFIX = 'promos_page_';
const PROMO_ITEM_PREFIX = 'promo_';

export async function handlePromotions(input: UserInput, session: SessionData): Promise<void> {
  const lang = (session.language || 'ru') as Language;
  const selection = input.listId || input.buttonId;

  const requestedPage = parsePageId(selection, PROMOS_PAGE_PREFIX) ?? 1;

  const picked = parseItemId(selection, PROMO_ITEM_PREFIX);
  if (picked) {
    await sessionStore.update(input.phone, { state: State.PROMO_DETAIL });
    const { handlePromoDetail } = await import('./promo-detail');
    await handlePromoDetail(input, { ...session, state: State.PROMO_DETAIL }, picked.id, picked.page);
    return;
  }

  if (selection === 'back_main') {
    const { handleWelcome } = await import('./welcome');
    await sessionStore.update(input.phone, { state: State.WELCOME });
    await handleWelcome(input, session);
    return;
  }

  const now = new Date();
  // If the user is in a branch context, narrow to promos that either target
  // that branch or have no branch set (the "all branches" convention).
  // Outside a branch context (main-menu PROMOTIONS), show everything.
  const branchFilter = session.branchId
    ? {
        OR: [
          { branches: { none: {} } },
          { branches: { some: { id: session.branchId } } },
        ],
      }
    : {};
  const promos = await (prisma as any).promotion.findMany({
    where: {
      startDate: { lte: now },
      endDate: { gte: now },
      ...branchFilter,
    },
    orderBy: { createdAt: 'desc' },
  });

  if (promos.length === 0) {
    await whatsappClient.sendButtons(
      input.phone,
      `${t(lang, 'promotions.no_active')}\n\n${t(lang, 'promotions.follow_updates')}`,
      [
        { id: 'back_main', title: t(lang, 'nav.main_menu') },
      ]
    );
    return;
  }

  const { rows, page, totalPages } = paginateRows(promos, requestedPage, {
    pagePrefix: PROMOS_PAGE_PREFIX,
    lang,
    toRow: (p: any, pg) => ({
      id: itemRowId(PROMO_ITEM_PREFIX, p.id, pg),
      title: p.title.slice(0, 24),
      description: p.description?.slice(0, 72) || undefined,
    }),
  });

  rows.push({ id: 'back_main', title: t(lang, 'back'), description: t(lang, 'nav.to_main') });

  let body = t(lang, 'promotions.title');
  if (totalPages > 1) body += `\n\n${pageLabel(lang, page, totalPages)}`;

  await whatsappClient.sendList(
    input.phone,
    body,
    t(lang, 'promotions.title').replace(/\s*🎁\s*/, ''),
    [{ title: t(lang, 'promotions.current'), rows }]
  );
}
