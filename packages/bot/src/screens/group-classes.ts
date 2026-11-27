import { UserInput } from '../whatsapp/types';
import { SessionData, sessionStore } from '../redis/session';
import { whatsappClient } from '../whatsapp/client';
import { prisma } from '../db/client';
import { State } from '../conversation/states';
import { t, type Language } from '../locales';
import { itemRowId, pageLabel, paginateRows, parseItemId, parsePageId } from './list-pagination';

export const CLASSES_PAGE_PREFIX = 'classes_page_';
const CLASS_ITEM_PREFIX = 'class_';

export async function handleGroupClasses(input: UserInput, session: SessionData): Promise<void> {
  const lang = (session.language || 'ru') as Language;
  const selection = input.listId || input.buttonId;

  const requestedPage = parsePageId(selection, CLASSES_PAGE_PREFIX) ?? 1;

  const picked = parseItemId(selection, CLASS_ITEM_PREFIX);
  if (picked) {
    await sessionStore.update(input.phone, { state: State.CLASS_DETAIL });
    const { handleClassDetail } = await import('./class-detail');
    await handleClassDetail(input, { ...session, state: State.CLASS_DETAIL }, picked.id, picked.page);
    return;
  }

  if (selection === 'back_bmenu') {
    await sessionStore.update(input.phone, { state: State.BRANCH_MENU });
    const { handleBranchMenu } = await import('./branch-menu');
    await handleBranchMenu(input, session);
    return;
  }

  if (!session.branchId) {
    await sessionStore.update(input.phone, { state: State.BRANCH_SELECTION, previousState: State.BRANCH_MENU });
    const { handleBranchSelection } = await import('./branch-selection');
    await handleBranchSelection(input, session);
    return;
  }

  const classes = await (prisma as any).groupClass.findMany({
    where: { branchId: session.branchId },
    include: { trainer: true },
    orderBy: { name: 'asc' },
  });

  if (classes.length === 0) {
    await whatsappClient.sendButtons(
      input.phone,
      `${t(lang, 'classes.no_classes')}\n\n${t(lang, 'classes.contact_manager')}`,
      [
        { id: 'back_bmenu', title: t(lang, 'back') },
      ]
    );
    return;
  }

  const { rows, page, totalPages } = paginateRows(classes, requestedPage, {
    pagePrefix: CLASSES_PAGE_PREFIX,
    lang,
    toRow: (c: any, p) => ({
      id: itemRowId(CLASS_ITEM_PREFIX, c.id, p),
      title: c.name.slice(0, 24),
      description: c.trainer ? `${t(lang, 'classes.trainer_label')} ${c.trainer.name}` : undefined,
    }),
  });

  rows.push({ id: 'back_bmenu', title: t(lang, 'back'), description: t(lang, 'nav.to_branch') });

  let body = `${t(lang, 'classes.title')} 👥\n\n${t(lang, 'classes.select_class')}`;
  if (totalPages > 1) body += `\n\n${pageLabel(lang, page, totalPages)}`;

  await whatsappClient.sendList(
    input.phone,
    body,
    t(lang, 'classes.classes_label'),
    [{ title: t(lang, 'classes.schedule'), rows }]
  );
}
