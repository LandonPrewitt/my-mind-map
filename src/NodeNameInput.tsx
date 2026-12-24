import { useEffect, useMemo, useState } from "react";
import { Combobox, type ComboboxProps } from "./components/ui/Combobox";
import { matchNodes, type LibraryNode } from "./engine/sharedNodes";
import { cn } from "./lib/cn";
import { listNodes } from "./storage/api";

/** The map being edited; its own nodes and names it already uses are not suggested. */
export type NamingContext = { slug: string; takenNames: string[] };

/** Text field for naming a new node that suggests nodes from other maps to reuse. */
export function NodeNameInput({
  here,
  suggest = true,
  onReuse,
  listClassName,
  ...props
}: Omit<ComboboxProps, "options" | "filter" | "onSelect"> & {
  here?: NamingContext;
  suggest?: boolean;
  onReuse: (node: LibraryNode) => void;
}) {
  const [library, setLibrary] = useState<LibraryNode[]>([]);
  useEffect(() => {
    if (!suggest) return;
    let cancelled = false;
    // Suggestions are optional: if they cannot load, naming a new node still works.
    listNodes().then((nodes) => { if (!cancelled) setLibrary(nodes); }, () => {});
    return () => { cancelled = true; };
  }, [suggest]);

  const matches = useMemo(
    () => (suggest ? matchNodes(library, props.value, here) : []),
    [suggest, library, props.value, here],
  );
  const options = useMemo(
    () => matches.map((node) => ({
      value: `${node.places[0].slug}/${node.places[0].id}`,
      textValue: node.name,
      label: (
        <>
          <span className="block truncate">{node.name}</span>
          <span className="block truncate text-xs font-normal text-muted">
            <span className="text-accent">{node.places.map((place) => place.title).join(", ")}</span>
            {node.preview && ` · ${node.preview}`}
          </span>
        </>
      ),
    })),
    [matches],
  );

  return (
    <Combobox
      {...props}
      options={options}
      filter={false}
      listClassName={cn("w-90 max-w-[calc(100vw-16px)]", listClassName)}
      onSelect={(option) => {
        const node = matches[options.findIndex((o) => o.value === option.value)];
        if (node) onReuse(node);
      }}
    />
  );
}
