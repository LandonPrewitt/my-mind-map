import { parseParentTags } from "./tagLookup";
import type { Attachment, NodeMeaning, Source } from "../schema";

export const AUTO_SAVE_DEBOUNCE_MS = 400;

export type AutoSaveStatus =
  | "idle"
  | "pending"
  | "saving"
  | "saved"
  | "invalid"
  | "error";

export type DraftValidation =
  | { valid: true }
  | {
      valid: false;
      reason: "name-required" | "new-group-name-required" | "uploading";
    };

export interface NormalizedEntityDraft {
  kind: "concept" | "group";
  meaning: NodeMeaning;
  name: string;
  aliases: string[];
  groupId: string;
  newGroupName: string;
  newGroupMeaning: NodeMeaning;
  definition: string;
  studyQuestion?: { prompt: string; answer: string };
  sources: Source[];
  attachments: Attachment[];
  visuals: string[];
  parentTags: string[];
}

export interface ConceptDraftInput {
  kind: "concept" | "group";
  meaning: NodeMeaning;
  name: string;
  aliases: string;
  groupId: string;
  newGroupName: string;
  newGroupMeaning: NodeMeaning;
  definition: string;
  questionPrompt: string;
  questionAnswer: string;
  sources: Source[];
  attachments: Attachment[];
  visuals: string[];
  parentTags: string;
}

export interface GroupDraftInput {
  kind: "concept" | "group";
  meaning: NodeMeaning;
  name: string;
  aliases: string;
  definition: string;
  questionPrompt: string;
  questionAnswer: string;
  sources: Source[];
  attachments: Attachment[];
  visuals: string[];
  parentTags: string;
}

function normalizeAliases(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeStudyQuestion(
  prompt: string,
  answer: string,
): { prompt: string; answer: string } | undefined {
  const p = prompt.trim();
  const a = answer.trim();
  return p && a ? { prompt: p, answer: a } : undefined;
}

export function normalizeConceptDraft(input: ConceptDraftInput): NormalizedEntityDraft {
  const isNewGroup = input.groupId === "__new__";
  return {
    kind: input.kind,
    meaning: input.meaning,
    name: input.name.trim(),
    aliases: normalizeAliases(input.aliases),
    groupId: isNewGroup ? "" : input.groupId,
    newGroupName: isNewGroup ? input.newGroupName.trim() : "",
    newGroupMeaning: isNewGroup ? input.newGroupMeaning : "concept",
    definition: input.definition.trim(),
    studyQuestion: normalizeStudyQuestion(input.questionPrompt, input.questionAnswer),
    sources: input.sources,
    attachments: input.attachments,
    visuals: input.visuals,
    parentTags: parseParentTags(input.parentTags),
  };
}

export function normalizeGroupDraft(input: GroupDraftInput): NormalizedEntityDraft {
  return {
    kind: input.kind,
    meaning: input.meaning,
    name: input.name.trim(),
    aliases: normalizeAliases(input.aliases),
    groupId: "",
    newGroupName: "",
    newGroupMeaning: "concept",
    definition: input.definition.trim(),
    studyQuestion: normalizeStudyQuestion(input.questionPrompt, input.questionAnswer),
    sources: input.sources,
    attachments: input.attachments,
    visuals: input.visuals,
    parentTags: parseParentTags(input.parentTags),
  };
}

export function serializeEntityDraft(draft: NormalizedEntityDraft): string {
  return JSON.stringify(draft);
}

export function validateAutoSaveDraft(input: {
  name: string;
  isNewParentGroup?: boolean;
  newGroupName?: string;
  uploadingCount: number;
}): DraftValidation {
  if (input.uploadingCount > 0) {
    return { valid: false, reason: "uploading" };
  }
  if (!input.name.trim()) {
    return { valid: false, reason: "name-required" };
  }
  if (input.isNewParentGroup && !input.newGroupName?.trim()) {
    return { valid: false, reason: "new-group-name-required" };
  }
  return { valid: true };
}

/**
 * Discrete controls (Meaning, Structure, Parent group, Links, Attachments, Visuals)
 * persist immediately (`0` ms), while text inputs debounce to avoid disk churn while typing.
 */
export function classifyAutoSaveDelay(
  prev: NormalizedEntityDraft,
  next: NormalizedEntityDraft,
  debounceMs = AUTO_SAVE_DEBOUNCE_MS,
): number {
  if (
    prev.kind !== next.kind ||
    prev.meaning !== next.meaning ||
    prev.groupId !== next.groupId ||
    (prev.newGroupMeaning !== next.newGroupMeaning && next.newGroupName.length > 0) ||
    JSON.stringify(prev.sources) !== JSON.stringify(next.sources) ||
    JSON.stringify(prev.attachments) !== JSON.stringify(next.attachments) ||
    JSON.stringify(prev.visuals) !== JSON.stringify(next.visuals)
  ) {
    return 0;
  }
  return debounceMs;
}

export interface AutoSaveSaveResult<T> {
  ok: boolean;
  errors?: string[];
  savedSnapshot?: T;
  savedSignature?: string;
}

export interface AutoSaveSchedulerOptions<T> {
  initialSnapshot: T;
  initialSignature: string;
  getDelay: (prev: T, next: T) => number;
  onSave: (snapshot: T) => Promise<AutoSaveSaveResult<T>>;
  onStatusChange?: (status: AutoSaveStatus, errors: string[]) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface AutoSaveScheduler<T> {
  update: (
    snapshot: T,
    signature: string,
    validation: DraftValidation,
    externalBusy?: boolean,
  ) => void;
  notifyReady: () => void;
  flush: () => Promise<{ ok: boolean; errors?: string[] }>;
  dispose: (flushPending?: boolean) => void;
  getStatus: () => AutoSaveStatus;
  getLastSavedSignature: () => string;
}

export function createAutoSaveScheduler<T>(
  options: AutoSaveSchedulerOptions<T>,
): AutoSaveScheduler<T> {
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer =
    options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let lastSavedSnapshot = options.initialSnapshot;
  let lastSavedSignature = options.initialSignature;
  let latestSnapshot = options.initialSnapshot;
  let latestSignature = options.initialSignature;
  let latestValidation: DraftValidation = { valid: true };
  let externalBusy = false;
  let inFlight = false;
  let inFlightPromise: Promise<AutoSaveSaveResult<T>> | null = null;
  let timer: unknown = null;
  let hasSaved = false;
  let dirtyWhileBusy = false;
  let disposed = false;
  let status: AutoSaveStatus = "idle";

  const getValidation = (): DraftValidation => latestValidation;

  function cancelTimer() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }

  function emit(nextStatus: AutoSaveStatus, errors: string[] = []) {
    status = nextStatus;
    if (!disposed) {
      options.onStatusChange?.(nextStatus, errors);
    }
  }

  function scheduleIfDirty() {
    if (disposed || inFlight || externalBusy) return;
    if (!latestValidation.valid || latestSignature === lastSavedSignature) return;
    cancelTimer();
    const delay = options.getDelay(lastSavedSnapshot, latestSnapshot);
    if (delay <= 0) {
      void executeSave();
    } else {
      emit("pending");
      timer = setTimer(() => {
        timer = null;
        void executeSave();
      }, delay);
    }
  }

  async function executeSave(ignoreExternalBusy = false): Promise<AutoSaveSaveResult<T>> {
    if (disposed || inFlight || (!ignoreExternalBusy && externalBusy)) {
      return { ok: true };
    }
    if (!latestValidation.valid || latestSignature === lastSavedSignature) {
      return { ok: true };
    }
    cancelTimer();
    const targetSnapshot = latestSnapshot;
    const targetSignature = latestSignature;
    inFlight = true;
    dirtyWhileBusy = false;
    emit("saving");

    const promise = (async () => {
      try {
        return await options.onSave(targetSnapshot);
      } catch (error) {
        return { ok: false, errors: [String(error)] } as AutoSaveSaveResult<T>;
      }
    })();
    inFlightPromise = promise;

    const res = await promise;
    inFlight = false;
    inFlightPromise = null;

    if (res.ok) {
      lastSavedSnapshot = res.savedSnapshot ?? targetSnapshot;
      lastSavedSignature = res.savedSignature ?? targetSignature;
      hasSaved = true;
      if (latestSignature === lastSavedSignature) {
        dirtyWhileBusy = false;
        emit("saved");
      } else if (!disposed) {
        const currentValidation = getValidation();
        if (!currentValidation.valid) {
          emit(currentValidation.reason === "uploading" ? "saved" : "invalid");
        } else {
          dirtyWhileBusy = true;
          emit("pending");
          if (!externalBusy) {
            scheduleIfDirty();
          }
        }
      }
    } else if (res.errors && res.errors.length > 0) {
      emit("error", res.errors);
    } else {
      emit(hasSaved ? "saved" : "idle");
    }

    return res;
  }

  return {
    update(snapshot, signature, validation, isExternalBusy = false) {
      if (disposed) return;
      latestSnapshot = snapshot;
      latestSignature = signature;
      latestValidation = validation;
      externalBusy = isExternalBusy;

      if (!validation.valid) {
        cancelTimer();
        dirtyWhileBusy = false;
        if (!inFlight) {
          emit(
            validation.reason === "uploading"
              ? hasSaved
                ? "saved"
                : "idle"
              : "invalid",
          );
        }
        return;
      }

      if (signature === lastSavedSignature) {
        cancelTimer();
        dirtyWhileBusy = false;
        if (!inFlight) {
          emit(hasSaved ? "saved" : "idle");
        }
        return;
      }

      if (inFlight || externalBusy) {
        dirtyWhileBusy = true;
        cancelTimer();
        if (!inFlight) emit("pending");
        return;
      }

      scheduleIfDirty();
    },

    notifyReady() {
      if (disposed) return;
      externalBusy = false;
      if (dirtyWhileBusy && !inFlight) {
        scheduleIfDirty();
      }
    },

    async flush() {
      if (disposed) return { ok: true };
      cancelTimer();
      if (inFlightPromise) {
        await inFlightPromise;
      }
      if (!latestValidation.valid || latestSignature === lastSavedSignature) {
        return { ok: true };
      }
      return executeSave(true);
    },

    dispose(flushPending = true) {
      if (disposed) return;
      cancelTimer();
      if (
        flushPending &&
        !inFlight &&
        latestValidation.valid &&
        latestSignature !== lastSavedSignature
      ) {
        void options.onSave(latestSnapshot);
      }
      disposed = true;
    },

    getStatus() {
      return status;
    },

    getLastSavedSignature() {
      return lastSavedSignature;
    },
  };
}
