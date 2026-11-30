import { useEffect, useId, useRef } from "react";
import { sanitizeRichHtml } from "@domain/sanitizeRichHtml";

interface RichTextEditorProps {
  label: string;
  placeholder: string;
  value: string;
  onChange: (sanitizedHtml: string) => void;
  toolbarLabels: {
    bold: string;
    italic: string;
    underline: string;
    heading: string;
    bulletList: string;
    quote: string;
    clear: string;
  };
}

export function RichTextEditor({
  label,
  placeholder,
  value,
  onChange,
  toolbarLabels,
}: RichTextEditorProps) {
  const editorId = useId();
  const labelId = useId();
  const editorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) {
      return;
    }
    if (el.innerHTML !== value && document.activeElement !== el) {
      el.innerHTML = value;
    }
  }, [value]);

  const emitCleaned = () => {
    const el = editorRef.current;
    if (!el) {
      return;
    }
    onChange(sanitizeRichHtml(el.innerHTML));
  };

  const applyCommand = (command: string, arg?: string) => {
    const el = editorRef.current;
    if (!el) {
      return;
    }
    el.focus();
    try {
      document.execCommand(command, false, arg);
    } catch {
      // Ignore unsupported browser commands safely
    }
    emitCleaned();
  };

  const handleClear = () => {
    const el = editorRef.current;
    if (!el) {
      return;
    }
    const plain = el.innerText.trim();
    el.innerHTML = plain ? `<p>${plain.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>` : "";
    emitCleaned();
  };

  return (
    <div className="party-field" style={{ gridColumn: "1 / -1" }}>
      <span id={labelId} className="party-label">
        {label}
      </span>
      <div className="rich-editor">
        <div className="rich-editor__toolbar" role="toolbar" aria-labelledby={labelId}>
          <button
            type="button"
            className="rich-editor__tool"
            onClick={() => applyCommand("bold")}
          >
            <strong>B</strong> <span>{toolbarLabels.bold}</span>
          </button>
          <button
            type="button"
            className="rich-editor__tool"
            onClick={() => applyCommand("italic")}
          >
            <em>I</em> <span>{toolbarLabels.italic}</span>
          </button>
          <button
            type="button"
            className="rich-editor__tool"
            onClick={() => applyCommand("underline")}
          >
            <u>U</u> <span>{toolbarLabels.underline}</span>
          </button>
          <button
            type="button"
            className="rich-editor__tool"
            onClick={() => applyCommand("formatBlock", "h3")}
          >
            <span>H</span> <span>{toolbarLabels.heading}</span>
          </button>
          <button
            type="button"
            className="rich-editor__tool"
            onClick={() => applyCommand("insertUnorderedList")}
          >
            <span>•</span> <span>{toolbarLabels.bulletList}</span>
          </button>
          <button
            type="button"
            className="rich-editor__tool"
            onClick={() => applyCommand("formatBlock", "blockquote")}
          >
            <span>“</span> <span>{toolbarLabels.quote}</span>
          </button>
          <button type="button" className="rich-editor__tool" onClick={handleClear}>
            {toolbarLabels.clear}
          </button>
        </div>
        <div
          id={editorId}
          ref={editorRef}
          className="rich-editor__surface"
          contentEditable
          role="textbox"
          aria-multiline="true"
          aria-labelledby={labelId}
          data-placeholder={placeholder}
          onInput={emitCleaned}
          onBlur={emitCleaned}
        />
      </div>
    </div>
  );
}
