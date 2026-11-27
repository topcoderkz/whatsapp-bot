import { UserInput } from '../whatsapp/types';
import { SessionData, sessionStore } from '../redis/session';
import { whatsappClient } from '../whatsapp/client';
import { prisma } from '../db/client';
import { State } from '../conversation/states';
import { t, type Language } from '../locales';
import { itemRowId, pageLabel, paginateRows, parseItemId, parsePageId } from './list-pagination';

export const TRAINERS_PAGE_PREFIX = 'trainers_page_';
const TRAINER_ITEM_PREFIX = 'trainer_';

export async function handleTrainers(input: UserInput, session: SessionData): Promise<void> {
  const lang = (session.language || 'ru') as Language;
  const selection = input.listId || input.buttonId;

  // "➡️ Ещё" / "↩️ В начало" rows and the profile's "⬅️ К тренерам" button
  // carry the page to render; anything else (entry from branch menu) → page 1.
  const requestedPage = parsePageId(selection, TRAINERS_PAGE_PREFIX) ?? 1;

  const picked = parseItemId(selection, TRAINER_ITEM_PREFIX);
  if (picked) {
    await sessionStore.update(input.phone, { state: State.TRAINER_PROFILE });
    const { handleTrainerProfile } = await import('./trainer-profile');
    await handleTrainerProfile(input, { ...session, state: State.TRAINER_PROFILE }, picked.id, picked.page);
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

  const trainers = await (prisma as any).trainer.findMany({
    where: { branchId: session.branchId },
    orderBy: { name: 'asc' },
  });

  if (trainers.length === 0) {
    await whatsappClient.sendButtons(
      input.phone,
      `${t(lang, 'trainers.no_trainers')}\n\n${t(lang, 'trainers.contact_manager')}`,
      [
        { id: 'back_bmenu', title: t(lang, 'back') },
      ]
    );
    return;
  }

  const { rows, page, totalPages } = paginateRows(trainers, requestedPage, {
    pagePrefix: TRAINERS_PAGE_PREFIX,
    lang,
    toRow: (tr: any, p) => ({
      id: itemRowId(TRAINER_ITEM_PREFIX, tr.id, p),
      title: tr.name.slice(0, 24),
      description: tr.specialization?.slice(0, 72) || undefined,
    }),
  });

  rows.push({ id: 'back_bmenu', title: t(lang, 'back'), description: t(lang, 'nav.to_branch') });

  let body = `${t(lang, 'trainers.title')} 👨‍🏫\n\n${t(lang, 'trainers.select_trainer')}`;
  if (totalPages > 1) body += `\n\n${pageLabel(lang, page, totalPages)}`;

  await whatsappClient.sendList(
    input.phone,
    body,
    t(lang, 'trainers.title'),
    [{ title: t(lang, 'trainers.title'), rows }]
  );
}
