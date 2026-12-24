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
import type { LibraryNode } from "./engine/sharedNodes";
import { mapFonts } from "./mapFonts";
import { NodeNameInput, type NamingContext } from "./NodeNameInput";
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
  width = 192,
  fontSize: fixedFontSize,
  align = "center",
  zoom = 1,
  here,
  onCommit,
  onReuse,
  onCancel,
}: {
  id: string;
  initialValue?: string;
  fallback: string;
  mode?: InlineTitleMode;
  font: MapFontId;
  ink: string;
  width?: number;
  /** Size of the name being replaced; by default the text shrinks to fit a node. */
  fontSize?: number;
  align?: "center" | "left";
  zoom?: number;
  here?: NamingContext;
  onCommit: (draft: string) => void;
  /** Use a node from another map instead of naming a new one. */
  onReuse?: (node: LibraryNode) => void;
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
  const fontSize = fixedFontSize ?? Math.max(12, labelSize(displayForSize, Math.max(19, Math.min(13 / zoom, 44)), font));

  return (
    <foreignObject
      x={-width / 2}
      y={-24}
      width={width}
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
        <NodeNameInput
          ref={inputRef}
          type="text"
          follow
          suggest={mode === "create" && !!onReuse}
          here={here}
          onReuse={(node) => {
            if (finishedRef.current) return;
            finishedRef.current = true;
            onReuse?.(node);
          }}
          value={draft}
          placeholder={fallback}
          aria-label={mode === "rename" ? "Edit node name" : "New node name"}
          data-inline-title-input={id}
          data-tour-node-name=""
          spellCheck={false}
          style={{
            fontFamily: mapFonts[font].family,
            fontSize,
            fontWeight: 700,
            color: ink,
            caretColor: ink,
            textAlign: align,
          }}
          className="w-full rounded-none border-0 bg-transparent p-0 leading-tight outline-none focus-visible:outline-none placeholder:text-current placeholder:opacity-45"
          onChange={setDraft}
          onKeyDown={handleKeyDown}
          onKeyUp={stopCanvasEvent}
          onBlur={(e) => commit(e.currentTarget.value)}
        />
      </div>
    </foreignObject>
  );
});
