import { useRef, type KeyboardEvent } from "react";

export interface TabItem<Id extends string> {
  id: Id;
  label: string;
}

interface TabsProps<Id extends string> {
  /** Prefix of the tab and panel ids. */
  name: string;
  label: string;
  items: ReadonlyArray<TabItem<Id>>;
  active: Id;
  onSelect: (id: Id) => void;
}

export const tabId = (name: string, id: string) => `${name}-tab-${id}`;
export const tabPanelId = (name: string, id: string) => `${name}-panel-${id}`;

/** A tab bar: one tab stop, arrow keys / Home / End move between the tabs. */
export function Tabs<Id extends string>({ name, label, items, active, onSelect }: TabsProps<Id>) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  const move = (event: KeyboardEvent, index: number) => {
    const last = items.length - 1;
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons.current[next]?.focus();
    onSelect(items[next]!.id);
  };

  return (
    <div className="party-tabs" role="tablist" aria-label={label}>
      {items.map((item, index) => (
        <button
          key={item.id}
          ref={(node) => {
            buttons.current[index] = node;
          }}
          type="button"
          role="tab"
          id={tabId(name, item.id)}
          aria-controls={tabPanelId(name, item.id)}
          aria-selected={item.id === active}
          tabIndex={item.id === active ? 0 : -1}
          className={`party-chip${item.id === active ? " party-chip--active" : ""}`}
          onClick={() => onSelect(item.id)}
          onKeyDown={(event) => move(event, index)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
