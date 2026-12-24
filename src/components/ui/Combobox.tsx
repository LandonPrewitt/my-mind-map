/**
 * Combobox: text input with a custom suggestion list. Replaces <input list> +
 * <datalist>, and also suits search boxes with a results dropdown.
 *
 * The text stays free-form (`value`/`onChange` hold what is typed). Suggestions are
 * filtered as you type (case-insensitive "contains" by default). ArrowDown/ArrowUp
 * move through suggestions, Enter picks the highlighted one, Escape closes the list
 * (a second Escape reaches your own onKeyDown), Tab closes it. With nothing
 * highlighted, Enter does what it normally does (e.g. submits the form).
 * Picking calls `onSelect(option)` when given, otherwise puts `option.value` into
 * the input through `onChange`.
 * ARIA: the input is an editable combobox with list autocomplete and an active
 * descendant; the list is rendered in a portal under the input.
 *
 * Every other <input> prop (placeholder, autoFocus, aria-label, onKeyDown, …)
 * passes through to the input.
 *
 * @example
 *   // Tag picker (was <input list> + <datalist>)
 *   <Combobox aria-label="Category" placeholder="Find or create a tag" autoFocus
 *     value={draft} onChange={type} options={tagNames} />
 *
 *   // Search box: first match highlighted, Enter opens it
 *   <Combobox aria-label="Search concepts" value={query} onChange={search}
 *     autoHighlight filter={false} emptyMessage="No match found."
 *     options={matches.map((c) => ({ value: c.id, label: c.name, hint: c.groupName }))}
 *     onSelect={(o) => open(o.value)} />
 */
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";

import { cn } from "../../lib/cn";
import { mergeRefs, textOf, useAnchored, useOutsidePress, type Placement } from "./floating";
import { ListboxPopup, nextEnabled, optionId, type ListItem } from "./listbox";

export interface ComboboxOption {
  value: string;
  /** Shown in the list; defaults to `value`. */
  label?: ReactNode;
  /** Text used for filtering when `label` is not a plain string. */
  textValue?: string;
  disabled?: boolean;
  hint?: ReactNode;
}

export interface ComboboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onSelect" | "size"> {
  value: string;
  onChange: (text: string) => void;
  /** Suggestions: plain strings or option objects. */
  options: Array<string | ComboboxOption>;
  /** Called when a suggestion is picked. Without it, the pick replaces the text. */
  onSelect?: (option: ComboboxOption) => void;
  /** Custom filter, or false when `options` are already filtered. */
  filter?: false | ((option: ComboboxOption, query: string) => boolean);
  /** Shown in the list when the text matches nothing. Omit to hide the list instead. */
  emptyMessage?: ReactNode;
  /** Highlight the first suggestion automatically so Enter picks it. */
  autoHighlight?: boolean;
  /** Open the list when the input gains focus (default false: opens on typing or ArrowDown). */
  openOnFocus?: boolean;
  /** Most suggestions to show (default 50). */
  limit?: number;
  placement?: Placement;
  /** Keep the list attached to an input that moves, such as one on the map. */
  follow?: boolean;
  /** Classes for the input. */
  className?: string;
  /** Classes for the popup list. */
  listClassName?: string;
  ref?: Ref<HTMLInputElement>;
}

const defaultFilter = (option: ComboboxOption, query: string) =>
  textOf({ ...option, label: option.label ?? option.value }).toLowerCase().includes(query.trim().toLowerCase());

export function Combobox({
  value,
  onChange,
  options,
  onSelect,
  filter = defaultFilter,
  emptyMessage,
  autoHighlight = false,
  openOnFocus = false,
  limit = 50,
  placement = "bottom-start",
  follow,
  className,
  listClassName,
  disabled,
  onKeyDown,
  onFocus,
  onBlur,
  ref,
  ...inputProps
}: ComboboxProps) {
  const listId = useId() + "-list";
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputEl = useRef<HTMLInputElement | null>(null);

  const normalized = useMemo(
    () => options.map((o): ComboboxOption => (typeof o === "string" ? { value: o } : o)),
    [options],
  );
  const visible = useMemo(() => {
    const list = filter && value.trim() ? normalized.filter((o) => filter(o, value)) : normalized;
    return list.slice(0, limit);
  }, [normalized, filter, value, limit]);
  const items: ListItem[] = useMemo(
    () => visible.map((o) => ({ ...o, label: o.label ?? o.value, group: -1 })),
    [visible],
  );

  // Keep the highlight valid as the list changes.
  useEffect(() => {
    setActiveIndex((i) => {
      if (autoHighlight) return items.findIndex((it) => !it.disabled);
      return i < items.length ? i : -1;
    });
  }, [items, autoHighlight]);

  const { refs, floatingStyles, placement: actualPlacement } = useAnchored({
    open,
    placement,
    offset: 4,
    matchWidth: true,
    fitHeight: true,
    follow,
  });
  const showList = open && !disabled && (items.length > 0 || (!!emptyMessage && value.trim() !== ""));

  const close = () => {
    setOpen(false);
    if (!autoHighlight) setActiveIndex(-1);
  };
  useOutsidePress(open, [() => inputEl.current, () => refs.floating.current], close);

  const pick = (index: number) => {
    const option = visible[index];
    if (!option || option.disabled) return;
    if (onSelect) onSelect(option);
    else onChange(option.value);
    close();
  };

  return (
    <>
      <input
        {...inputProps}
        ref={mergeRefs(ref, inputEl, refs.setReference)}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={showList ? listId : undefined}
        aria-activedescendant={showList && activeIndex >= 0 ? optionId(listId, activeIndex) : undefined}
        autoComplete="off"
        disabled={disabled}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={(e) => {
          onFocus?.(e);
          if (openOnFocus) setOpen(true);
        }}
        onBlur={(e) => {
          onBlur?.(e);
          close();
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) setOpen(true);
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActiveIndex((i) => (i < 0 && step < 0 ? nextEnabled(items, items.length, -1) : nextEnabled(items, i, step)));
            return;
          }
          if (e.key === "Enter" && showList && activeIndex >= 0) {
            e.preventDefault();
            pick(activeIndex);
            return;
          }
          if (e.key === "Escape" && showList) {
            e.preventDefault();
            e.stopPropagation();
            close();
            return;
          }
          if (e.key === "Tab") close();
          onKeyDown?.(e);
        }}
        className={cn(
          "min-w-0 rounded-control border border-line bg-surface px-3 py-1.5 font-sans text-sm text-ink transition placeholder:text-muted",
          "focus-visible:border-[color-mix(in_srgb,var(--mint)_45%,var(--line))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          "disabled:cursor-not-allowed disabled:opacity-45",
          className,
        )}
      />
      <ListboxPopup
        open={showList}
        id={listId}
        items={items}
        groups={[]}
        activeIndex={activeIndex}
        floatingRef={refs.setFloating}
        floatingStyles={floatingStyles}
        placement={actualPlacement}
        onPick={pick}
        onHover={setActiveIndex}
        empty={emptyMessage}
        className={listClassName}
        label={typeof inputProps["aria-label"] === "string" ? inputProps["aria-label"] : undefined}
      />
    </>
  );
}
