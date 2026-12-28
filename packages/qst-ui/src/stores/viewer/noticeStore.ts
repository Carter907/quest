import { makeAutoObservable } from 'mobx';

/** How long a brief notice stays, including its fade-out. */
export const BRIEF_NOTICE_MS = 4000;

export interface Notice {
  id: number;
  text: string;
  tone: 'info' | 'error';
  /** Stays until dismissed. */
  sticky: boolean;
}

/** Short messages shown over the page. */
export class NoticeStore {
  notices: Notice[] = [];
  private nextId = 1;

  constructor() {
    makeAutoObservable<NoticeStore, 'nextId'>(this, { nextId: false }, { autoBind: true });
  }

  /** Replaces the last brief notice, so confirmations don't pile up. */
  info(text: string, { sticky = false } = {}) {
    this.add({ text, tone: 'info', sticky });
  }

  /** Returns the notice's id, for dismissing it once the problem is over. */
  error(text: string): number {
    return this.add({ text, tone: 'error', sticky: true });
  }

  dismiss(id: number) {
    this.notices = this.notices.filter((n) => n.id !== id);
  }

  private add(notice: Omit<Notice, 'id'>): number {
    const id = this.nextId++;
    const kept = this.notices.filter((n) => n.sticky && n.text !== notice.text);
    this.notices = [...kept, { id, ...notice }];
    if (!notice.sticky) {
      setTimeout(() => this.dismiss(id), BRIEF_NOTICE_MS);
    }
    return id;
  }
}
