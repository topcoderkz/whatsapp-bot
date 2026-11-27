import { UserInput } from '../whatsapp/types';
import { SessionData, sessionStore } from '../redis/session';
import { whatsappClient } from '../whatsapp/client';
import { prisma } from '../db/client';
import { State } from '../conversation/states';
import { t, type Language } from '../locales';
import { parsePageId } from './list-pagination';
import { CLASSES_PAGE_PREFIX } from './group-classes';

export async function handleClassDetail(
  input: UserInput,
  session: SessionData,
  classId?: number,
  page = 1
): Promise<void> {
  const lang = (session.language || 'ru') as Language;
  const selection = input.listId || input.buttonId;

  // "classes_page_N" returns to the page the class was picked from;
  // "back_classes" is the legacy id in older chat messages.
  if (selection === 'back_classes' || parsePageId(selection, CLASSES_PAGE_PREFIX) !== null) {
    await sessionStore.update(input.phone, { state: State.GROUP_CLASSES });
    const { handleGroupClasses } = await import('./group-classes');
    await handleGroupClasses(input, session);
    return;
  }

  if (selection === 'back_bmenu') {
    await sessionStore.update(input.phone, { state: State.BRANCH_MENU });
    const { handleBranchMenu } = await import('./branch-menu');
    await handleBranchMenu(input, session);
    return;
  }

  if (!classId) {
    await sessionStore.update(input.phone, { state: State.GROUP_CLASSES });
    const { handleGroupClasses } = await import('./group-classes');
    await handleGroupClasses(input, session);
    return;
  }

  const groupClass = await (prisma as any).groupClass.findFirst({
    where: { id: classId },
    include: { trainer: true },
  });

  if (!groupClass) {
    await whatsappClient.sendText(input.phone, t(lang, 'classes.not_found'));
    await sessionStore.update(input.phone, { state: State.GROUP_CLASSES });
    const { handleGroupClasses } = await import('./group-classes');
    // Swap the "class_X" selection for the page id — passing it through
    // unchanged makes the list re-open this (missing) class in a loop.
    await handleGroupClasses(
      { ...input, listId: `${CLASSES_PAGE_PREFIX}${page}`, buttonId: undefined },
      session
    );
    return;
  }

  // Format schedule from JSON
  const schedule = groupClass.schedule as Record<string, string>;
  const scheduleLines = Object.entries(schedule)
    .map(([day, time]) => `• ${day}: ${time}`)
    .join('\n');

  let text = `${groupClass.name} 👥\n\n`;
  if (groupClass.description) text += `${groupClass.description}\n\n`;
  if (groupClass.trainer) text += `👨‍🏫 ${t(lang, 'classes.trainer_label')} ${groupClass.trainer.name}\n`;
  if (groupClass.capacity) text += `👥 ${t(lang, 'classes.capacity')}: ${groupClass.capacity}\n`;
  text += `\n📅 ${t(lang, 'classes.schedule')}:\n${scheduleLines || t(lang, 'classes.check_manager')}`;

  await whatsappClient.sendButtons(
    input.phone,
    text,
    [
      { id: `${CLASSES_PAGE_PREFIX}${page}`, title: t(lang, 'classes.back_to_classes') },
      { id: 'back_bmenu', title: t(lang, 'nav.branch_menu') },
    ]
  );
}
