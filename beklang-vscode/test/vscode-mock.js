'use strict';
// Testlar uchun soxta `vscode` moduli: faqat kengaytma ishlatadigan qismlari.

class Position {
    constructor(line, character) { this.line = line; this.character = character; }
}

class Range {
    constructor(a, b, c, d) {
        if (typeof a === 'object') { this.start = a; this.end = b; }
        else { this.start = new Position(a, b); this.end = new Position(c, d); }
    }
}

class CodeActionKind {
    constructor(value) { this.value = value; }
    append(part) { return new CodeActionKind(`${this.value}.${part}`); }
    contains(other) { return other.value === this.value || other.value.startsWith(this.value + '.'); }
    intersects(other) { return this.contains(other) || other.contains(this); }
}
CodeActionKind.Empty = new CodeActionKind('');
CodeActionKind.QuickFix = new CodeActionKind('quickfix');
CodeActionKind.Source = new CodeActionKind('source');
CodeActionKind.SourceOrganizeImports = new CodeActionKind('source.organizeImports');

class WorkspaceEdit {
    constructor() { this.map = new Map(); }
    set(uri, edits) { this.map.set(uri.toString(), edits); }
    replace(uri, range, text) {
        const list = this.map.get(uri.toString()) || [];
        list.push({ range, newText: text });
        this.map.set(uri.toString(), list);
    }
    insert(uri, position, text) { this.replace(uri, new Range(position, position), text); }
    entries() { return [...this.map.values()]; }
}

const registered = { codeActions: [], commands: new Map(), onChange: [], onWillSave: [] };
const config = { 'imports.addOnTheFly': true, 'imports.optimizeOnSave': true };
const statusMessages = [];

const vscode = {
    Position,
    Range,
    CodeActionKind,
    WorkspaceEdit,
    CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } },
    TextEdit: { replace: (range, newText) => ({ range, newText }) },
    EventEmitter: class { constructor() { this.event = () => {}; } fire() {} },
    window: {
        activeTextEditor: undefined,
        setStatusBarMessage: (m) => statusMessages.push(m),
    },
    workspace: {
        getConfiguration: () => ({ get: (k, d) => (k in config ? config[k] : d) }),
        onDidChangeTextDocument: (fn) => { registered.onChange.push(fn); return { dispose() {} }; },
        onWillSaveTextDocument: (fn) => { registered.onWillSave.push(fn); return { dispose() {} }; },
    },
    languages: {
        registerCodeActionsProvider: (sel, provider) => { registered.codeActions.push(provider); return { dispose() {} }; },
    },
    commands: {
        registerCommand: (id, fn) => { registered.commands.set(id, fn); return { dispose() {} }; },
    },
};

/** Matndan soxta TextDocument. */
function makeDoc(text, fsPath) {
    const doc = {
        text,
        version: 1,
        languageId: 'beklang',
        uri: { fsPath, scheme: 'file', toString: () => fsPath },
        getText() { return this.text; },
        get lineCount() { return this.text.split(/\r?\n/).length; },
        lineAt(i) {
            const line = this.text.split(/\r?\n/)[i];
            return { text: line, range: { end: new Position(i, line.length) } };
        },
        getWordRangeAtPosition(p, re = /\w+/) {
            const line = this.text.split(/\r?\n/)[p.line] || '';
            const g = new RegExp(re.source, 'g');
            for (const m of line.matchAll(g)) {
                if (m.index <= p.character && p.character <= m.index + m[0].length) {
                    return new Range(p.line, m.index, p.line, m.index + m[0].length);
                }
            }
            return undefined;
        },
    };
    doc.getText = function (r) {
        if (!r) return this.text;
        const lines = this.text.split(/\r?\n/);
        if (r.start.line === r.end.line) return lines[r.start.line].slice(r.start.character, r.end.character);
        return this.text;
    };
    return doc;
}

/** TextEdit'larni matnga qo'llash (oxiridan boshiga qarab). */
function applyEdits(text, edits) {
    const lines = text.split('\n');
    const offset = (p) => {
        let o = 0;
        for (let i = 0; i < p.line && i < lines.length; i++) o += lines[i].length + 1;
        return o + p.character;
    };
    const sorted = [...edits].sort((a, b) => offset(b.range.start) - offset(a.range.start));
    let out = text;
    for (const e of sorted) out = out.slice(0, offset(e.range.start)) + e.newText + out.slice(offset(e.range.end));
    return out;
}

/** Soxta editor: edit() builder orqali o'zgarishlarni hujjatga qo'llaydi. */
function makeEditor(doc, cursor) {
    return {
        document: doc,
        selection: { active: cursor },
        async edit(fn) {
            const edits = [];
            fn({ replace: (range, newText) => edits.push({ range, newText }) });
            doc.text = applyEdits(doc.text, edits);
            doc.version++;
            return true;
        },
    };
}

module.exports = { vscode, registered, config, statusMessages, makeDoc, makeEditor, applyEdits };
