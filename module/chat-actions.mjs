/**
 * @param {string} action  The button's data-action
 * @param {(message: ChatMessage, target: HTMLElement, event: PointerEvent) => any} handler
 */
export function registerChatAction(action, handler) {
  const ChatLog = CONFIG.ui.chat;
  ChatLog.DEFAULT_OPTIONS.actions ??= {};
  ChatLog.DEFAULT_OPTIONS.actions[action] = function(event, target) {
    event.preventDefault();
    const id = target.closest("[data-message-id]")?.dataset.messageId;
    const message = game.messages.get(id);
    if (message) return handler(message, target, event);
  };
}
