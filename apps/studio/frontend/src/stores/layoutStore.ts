import { action, makeObservable, observable } from 'mobx';
import { LayoutStore, type LayoutStoreHost } from '@qst/ui/stores/layoutStore';
import type { RightTab } from '@qst/ui/stores/types';

export interface ToastItem {
  id: number;
  message: string;
  detail?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export type StudioRightTab = RightTab | 'questions';

export class StudioLayoutStore extends LayoutStore {
  private nextToastId = 1;
  private toastTimers = new Map<number, ReturnType<typeof setTimeout>>();

  toasts: ToastItem[] = [];

  constructor(host: LayoutStoreHost) {
    super(host);
    makeObservable(this, {
      toasts: observable,
      showToast: action.bound,
      dismissToast: action.bound
    });
  }

  showToast(
    message: string,
    opts?: { detail?: string; tone?: ToastItem['tone']; durationMs?: number }
  ) {
    const id = this.nextToastId++;
    const item: ToastItem = {
      id,
      message,
      detail: opts?.detail,
      tone: opts?.tone ?? 'info'
    };
    this.toasts = [...this.toasts.slice(-3), item];

    const duration = opts?.durationMs ?? (item.tone === 'error' ? 7500 : 4200);
    const timer = setTimeout(() => {
      this.dismissToast(id);
    }, duration);
    this.toastTimers.set(id, timer);
  }

  dismissToast(id: number) {
    const timer = this.toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.toastTimers.delete(id);
    }
    this.toasts = this.toasts.filter((t) => t.id !== id);
  }
}
