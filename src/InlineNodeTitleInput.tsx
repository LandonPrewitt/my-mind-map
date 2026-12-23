import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type SyntheticEvent,
} from "react";
import {
  inlineTitleKeyAction,
  type InlineTitleMode,
} from "./engine/inlineTitle";
import { mapFonts } from "./mapFonts";
import { labelSize } from "./NodeFace";
import type { MapFontId } from "./schema/appearance";

const stopCanvasEvent = (e: SyntheticEvent) => {
  e.stopPropagation();
};

export const InlineNodeTitleInput = memo(function InlineNodeTitleInput({
  id,
  initialValue = "",
  fallback,
  mode = "create",
  font,
  ink,
  onCommit,
  onCancel,
}: {
  id: string;
  initialValue?: string;
  fallback: string;
  mode?: InlineTitleMode;
  font: MapFontId;
  ink: string;
  onCommit: (draft: string) => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    if (initialValue) input.select();
  }, []);

  const commit = useCallback(
    (value: string) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      onCommit(value);
    },
    [onCommit],
  );

  const cancel = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (onCancel) onCancel();
    else onCommit(fallback);
  }, [fallback, onCancel, onCommit]);

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLInputElement>) => {
      e.stopPropagation();
      const action = inlineTitleKeyAction(e, mode);
      if (action === "commit") {
        e.preventDefault();
        e.nativeEvent.stopPropagation();
        commit(e.currentTarget.value);
      } else if (action === "cancel") {
        e.preventDefault();
        e.nativeEvent.stopPropagation();
        cancel();
      }
    },
    [cancel, commit, mode],
  );

  const displayForSize = draft || fallback;
  const fontSize = Math.max(12, labelSize(displayForSize, 19, font));

  return (
    <foreignObject
      x={-96}
      y={-24}
      width={192}
      height={48}
      style={{ overflow: "visible" }}
    >
      <div
        data-inline-editing="true"
        data-inline-title-editor={id}
        className="flex h-full w-full items-center justify-center"
        onPointerDown={stopCanvasEvent}
        onPointerMove={stopCanvasEvent}
        onPointerUp={stopCanvasEvent}
        onPointerCancel={stopCanvasEvent}
        onMouseDown={stopCanvasEvent}
        onClick={stopCanvasEvent}
        onDoubleClick={stopCanvasEvent}
        onWheel={stopCanvasEvent}
      >
        <input
          ref={inputRef}
          type="text"
          value={draft}
          placeholder={fallback}
          aria-label={mode === "rename" ? "Edit node name" : "New node name"}
          data-inline-title-input={id}
          data-tour-node-name=""
          spellCheck={false}
          autoComplete="off"
          style={{
            fontFamily: mapFonts[font].family,
            fontSize,
            fontWeight: 700,
            color: ink,
            caretColor: ink,
          }}
          className="w-full border-0 bg-transparent p-0 text-center leading-tight outline-none placeholder:text-current placeholder:opacity-45"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onKeyUp={stopCanvasEvent}
          onBlur={(e) => commit(e.currentTarget.value)}
        />
      </div>
    </foreignObject>
  );
});
