/**
 * Who wrote a message: the client or me (the freelancer). Every guess carries a confidence
 * and a reason id, and the review screen asks the user to check anything below SENDER_SURE.
 * The numbers here are rule weights, not measured accuracies.
 */
import type { SenderGuess } from '@molbhav/thread';

export interface Identity {
  /** "my email" from settings, compared case-insensitively; optional */
  myEmail?: string | undefined;
  /** the name I appear under in chats or emails; optional */
  myName?: string | undefined;
}

const norm = (s: string) => s.trim().toLowerCase();

/** words that mean the user in a pasted chat ("Me: …", "You: …") */
const ME_WORDS = new Set(['me', 'you', 'i', 'main', 'mai', 'myself', 'freelancer']);
const CLIENT_WORDS = new Set(['client', 'customer', 'them', 'they', 'buyer']);

export const fromEmailAddress = (
  address: string | null | undefined,
  name: string | null | undefined,
  id: Identity,
): SenderGuess => {
  if (id.myEmail && address) {
    return norm(address) === norm(id.myEmail)
      ? { sender: 'me', confidence: 0.98, reason: 'email_from_me' }
      : { sender: 'client', confidence: 0.9, reason: 'email_from_other' };
  }
  if (id.myName && name && norm(name) === norm(id.myName))
    return { sender: 'me', confidence: 0.85, reason: 'email_name_me' };
  // without my email, an uploaded email is most often the client's latest message
  return { sender: 'client', confidence: 0.6, reason: 'email_unknown_from' };
};

const EMAIL_IN = /<?([\w.+-]+@[\w-]+(?:\.[\w-]+)+)>?/;

/** "On …, Asha Rao <asha@x.in> wrote:" or an Outlook "From: …" line */
export const fromQuoteHeader = (
  header: string,
  topSender: SenderGuess,
  id: Identity,
): SenderGuess => {
  const email = EMAIL_IN.exec(header)?.[1] ?? null;
  if (email && id.myEmail) {
    return norm(email) === norm(id.myEmail)
      ? { sender: 'me', confidence: 0.95, reason: 'quote_header' }
      : { sender: 'client', confidence: 0.85, reason: 'quote_header' };
  }
  if (id.myName && norm(header).includes(norm(id.myName)))
    return { sender: 'me', confidence: 0.8, reason: 'quote_header' };
  // a quoted message is usually the other side's earlier mail
  return {
    sender: topSender.sender === 'me' ? 'client' : 'me',
    confidence: 0.55,
    reason: 'quote_header_turn',
  };
};

export const fromSpeakerName = (
  speaker: string | null,
  id: Identity,
  others: readonly string[],
): SenderGuess => {
  if (speaker === null) return { sender: 'client', confidence: 0.5, reason: 'no_speaker' };
  const s = norm(speaker);
  if (ME_WORDS.has(s)) return { sender: 'me', confidence: 0.9, reason: 'speaker_me_word' };
  if (CLIENT_WORDS.has(s))
    return { sender: 'client', confidence: 0.9, reason: 'speaker_client_word' };
  if (id.myName && s === norm(id.myName))
    return { sender: 'me', confidence: 0.95, reason: 'speaker_my_name' };
  if (id.myName) return { sender: 'client', confidence: 0.85, reason: 'speaker_other_name' };
  // two named people and one of them is a "me" word elsewhere: the named one is the client
  const named = new Set(others.map(norm).filter((o) => !ME_WORDS.has(o)));
  if (named.size === 1) return { sender: 'client', confidence: 0.75, reason: 'speaker_only_name' };
  return { sender: 'client', confidence: 0.5, reason: 'speaker_unknown' };
};

/**
 * Bubble side in a chat screenshot. In WhatsApp, Telegram, Instagram, iMessage and most
 * other apps the screenshot's owner (me) is on the right. `left` and `right` are the bubble's
 * edges in pixels; `width` is the image width.
 */
export const fromBubbleSide = (left: number, right: number, width: number): SenderGuess => {
  if (width <= 0) return { sender: 'client', confidence: 0.5, reason: 'bubble_unknown' };
  const gapLeft = left / width;
  const gapRight = (width - right) / width;
  const diff = gapLeft - gapRight;
  // a wide bubble (both gaps small) says little about the side
  const strength = Math.min(1, Math.abs(diff) / 0.25);
  const confidence = Math.round((0.5 + 0.45 * strength) * 100) / 100;
  if (diff > 0) return { sender: 'me', confidence, reason: 'bubble_right' };
  return { sender: 'client', confidence, reason: 'bubble_left' };
};

export const userToggle = (sender: 'client' | 'me'): SenderGuess => ({
  sender,
  confidence: 1,
  reason: 'user_toggle',
});
