'use strict';
// IntelliJ IDEA uslubidagi avtomatik import:
//  - avtoto'ldirishda tip tanlansa import o'zi qo'shiladi;
//  - yozish paytida yetishmagan import'lar o'zi qo'shiladi (nomlar yagona, demak har doim bir ma'noli);
//  - Alt+Enter / Ctrl+. : "Import user.User", "Barcha import'larni qo'shish", "Keraksiz import'ni olib tashlash";
//  - Optimize Imports (Ctrl+Alt+O, Shift+Alt+O) va saqlashda optimallashtirish.

const vscode = require('vscode');
const A = require('./analyzer');

const ORGANIZE_KIND = vscode.CodeActionKind.SourceOrganizeImports.append('beklang');

/**
 * @param {{ getContext: (doc) => ({project, rel} | null) }} deps
 */
function createImports({ getContext }) {
    const featureOfName = (project) => (name) => {
        const entries = project.declEntries(name);
        return entries.length ? A.featureOf(entries[0].rel) : null;
    };

    /** Hujjatning hozirgi matni bo'yicha (saqlanmagan o'zgarishlar bilan) tahlil. */
    function fresh(doc) {
        const ctx = getContext(doc);
        if (!ctx) return null;
        const file = A.parseFile(doc.getText(), ctx.rel);
        return { ctx, file, featureOf: featureOfName(ctx.project) };
    }

    function toTextEdit(doc, edit) {
        if (!edit) return null;
        const end = edit.endLine >= doc.lineCount
            ? doc.lineAt(doc.lineCount - 1).range.end
            : new vscode.Position(edit.endLine, 0);
        return vscode.TextEdit.replace(new vscode.Range(new vscode.Position(edit.startLine, 0), end), edit.newText);
    }

    /** Optimize Imports uchun TextEdit (o'zgarish bo'lmasa null). */
    function organizeEdit(doc, opts = {}) {
        const f = fresh(doc);
        if (!f) return null;
        return toTextEdit(doc, A.organizeImports(doc.getText(), f.file, f.featureOf, opts));
    }

    /** Bitta tipni import qiladigan TextEdit (allaqachon bor bo'lsa null). */
    function addImportEdit(doc, feature, name) {
        return organizeEdit(doc, { add: [{ feature, name }] });
    }

    function workspaceEdit(doc, textEdit) {
        const we = new vscode.WorkspaceEdit();
        we.set(doc.uri, [textEdit]);
        return we;
    }

    // --- Alt+Enter / Ctrl+. ---------------------------------------------------
    const codeActionProvider = {
        provideCodeActions(doc, range, context) {
            const f = fresh(doc);
            if (!f) return [];
            const actions = [];
            const plan = A.planImports(f.file, f.featureOf);

            // Kursor turgan yoki xato ko'rsatilgan tip uchun "Import feature.Tip"
            const names = new Set(context.diagnostics.filter((d) => d.code === 'E0107').map((d) => doc.getText(d.range)));
            const wordRange = doc.getWordRangeAtPosition(range.start, /[A-Z]\w*/);
            if (wordRange) names.add(doc.getText(wordRange));
            for (const name of names) {
                const miss = plan.missing.find((m) => m.name === name);
                if (!miss) continue;
                const edit = addImportEdit(doc, miss.feature, miss.name);
                if (!edit) continue;
                const action = new vscode.CodeAction(`Import \`${miss.feature}.${miss.name}\``, vscode.CodeActionKind.QuickFix);
                action.edit = workspaceEdit(doc, edit);
                action.diagnostics = context.diagnostics.filter((d) => d.code === 'E0107' && doc.getText(d.range) === name);
                action.isPreferred = true;
                actions.push(action);
            }

            if (plan.missing.length > 1) {
                const edit = organizeEdit(doc, { addOnly: true });
                if (edit) {
                    const action = new vscode.CodeAction(`Barcha yetishmagan import'larni qo'shish (${plan.missing.length})`, vscode.CodeActionKind.QuickFix);
                    action.edit = workspaceEdit(doc, edit);
                    actions.push(action);
                }
            }

            const importProblems = context.diagnostics.filter((d) => d.code === 'E0108' || d.code === 'E0109');
            if (importProblems.length) {
                const edit = organizeEdit(doc);
                if (edit) {
                    const action = new vscode.CodeAction('Keraksiz import\'larni olib tashlash (Optimize Imports)', vscode.CodeActionKind.QuickFix);
                    action.edit = workspaceEdit(doc, edit);
                    action.diagnostics = importProblems;
                    actions.push(action);
                }
            }

            // VS Code'ning o'z "Organize Imports" (Shift+Alt+O) va codeActionsOnSave uchun
            if (!context.only || context.only.contains(ORGANIZE_KIND)) {
                const edit = organizeEdit(doc);
                if (edit) {
                    const action = new vscode.CodeAction('Optimize Imports', ORGANIZE_KIND);
                    action.edit = workspaceEdit(doc, edit);
                    actions.push(action);
                }
            }
            return actions;
        },
    };

    // --- Optimize Imports buyrug'i (Ctrl+Alt+O) --------------------------------
    async function optimizeCommand() {
        const editor = vscode.window.activeTextEditor;
        if (!editor || editor.document.languageId !== 'beklang') return;
        const edit = organizeEdit(editor.document);
        if (!edit) {
            vscode.window.setStatusBarMessage('$(check) Import\'lar tartibda', 2000);
            return;
        }
        await editor.edit((b) => b.replace(edit.range, edit.newText));
        vscode.window.setStatusBarMessage('$(check) Import\'lar optimallashtirildi', 2000);
    }

    // --- Yozish paytida (on the fly) -------------------------------------------
    const timers = new Map();
    function onDidChange(e) {
        const doc = e.document;
        if (doc.languageId !== 'beklang' || !e.contentChanges.length) return;
        if (!vscode.workspace.getConfiguration('beklang').get('imports.addOnTheFly', true)) return;
        const key = doc.uri.toString();
        clearTimeout(timers.get(key));
        timers.set(key, setTimeout(() => {
            timers.delete(key);
            addOnTheFly(doc);
        }, 700));
    }

    async function addOnTheFly(doc) {
        const editor = vscode.window.activeTextEditor;
        if (!editor || editor.document !== doc) return;
        const f = fresh(doc);
        if (!f) return;
        // Kursor turgan so'z hali yozilayotgan bo'lishi mumkin — unga tegmaymiz
        const typing = doc.getWordRangeAtPosition(editor.selection.active, /[A-Za-z_]\w*/);
        const typingWord = typing ? doc.getText(typing) : null;
        const add = A.planImports(f.file, f.featureOf).missing
            .filter((m) => m.name !== typingWord)
            .map(({ feature, name }) => ({ feature, name }));
        if (!add.length) return;
        const edit = organizeEdit(doc, { add });
        if (!edit || doc.version !== editor.document.version) return;
        await editor.edit((b) => b.replace(edit.range, edit.newText), { undoStopBefore: false, undoStopAfter: false });
    }

    // --- Saqlashda -------------------------------------------------------------
    function onWillSave(e) {
        const doc = e.document;
        if (doc.languageId !== 'beklang') return;
        if (!vscode.workspace.getConfiguration('beklang').get('imports.optimizeOnSave', true)) return;
        const edit = organizeEdit(doc);
        if (edit) e.waitUntil(Promise.resolve([edit]));
    }

    /**
     * Avtoto'ldirish uchun: hujjat bir marta tahlil qilinadi, keyin har bir tip uchun import tahriri beriladi.
     * @returns {(name: string) => ({feature: string, edit: vscode.TextEdit|null} | null)}
     */
    function completionImporter(doc) {
        const f = fresh(doc);
        if (!f) return () => null;
        const own = A.featureOf(f.ctx.rel);
        const text = doc.getText();
        const have = new Set(f.file.imports.filter((i) => !i.malformed).map((i) => i.name));
        return (name) => {
            const feature = f.featureOf(name);
            if (!feature || feature === own) return null;
            if (have.has(name)) return { feature, edit: null };
            return { feature, edit: toTextEdit(doc, A.organizeImports(text, f.file, f.featureOf, { add: [{ feature, name }] })) };
        };
    }

    return {
        register(context) {
            context.subscriptions.push(
                vscode.languages.registerCodeActionsProvider({ language: 'beklang', scheme: 'file' }, codeActionProvider, {
                    providedCodeActionKinds: [vscode.CodeActionKind.QuickFix, ORGANIZE_KIND],
                }),
                vscode.commands.registerCommand('beklang.optimizeImports', optimizeCommand),
                vscode.workspace.onDidChangeTextDocument(onDidChange),
                vscode.workspace.onWillSaveTextDocument(onWillSave),
            );
        },
        completionImporter,
    };
}

module.exports = { createImports };
