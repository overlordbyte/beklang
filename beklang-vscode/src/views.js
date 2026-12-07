'use strict';
// Activity Bar'dagi BekLang paneli: loyiha tuzilmasi va HTTP yo'llar.

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

const ROLE_ICONS = {
    DbModel: 'database', ApiModel: 'symbol-interface', Model: 'symbol-structure', ClientModel: 'symbol-interface',
    Error: 'error', Event: 'zap', Config: 'settings-gear',
    Principal: 'account', Mapper: 'symbol-namespace', Client: 'cloud', Repository: 'archive', UseCase: 'play-circle',
    Service: 'gear', Controller: 'globe', Job: 'watch', Listener: 'bell', Filter: 'filter', App: 'rocket',
    enum: 'symbol-enum', annotation: 'symbol-key', Test: 'beaker',
};

// Kirish adapterlaridan ichkariga: spetsifikatsiyadagi tartib (3-bo'lim)
const DIR_ORDER = ['controller', 'job', 'listener', 'usecase', 'service', 'model', 'repository', 'dbmodel', 'mapper', 'client', 'clientmodel',
    'apimodel', 'annotation', 'config', 'filter', 'principal'];
const GROUP_FILES = { Errors: ['error', 'error'], Enums: ['symbol-enum', 'enum'], Events: ['zap', 'event'] };

const METHOD_COLORS = {
    GET: 'charts.blue', POST: 'charts.green', PUT: 'charts.orange', PATCH: 'charts.yellow', DELETE: 'charts.red',
};

function readText(uri) {
    const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
    if (doc) return doc.getText();
    try { return fs.readFileSync(uri.fsPath, 'utf8'); } catch { return ''; }
}

// ---------------------------------------------------------------------------
// Loyiha tuzilmasi
// ---------------------------------------------------------------------------

class ProjectTree {
    constructor(projects) {
        this.projects = projects;
        this._emitter = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._emitter.event;
    }

    refresh() { this._emitter.fire(); }

    getTreeItem(node) { return node.item; }

    getChildren(node) {
        if (!node) {
            const roots = [...this.projects.values()].filter((p) => p.files.size);
            if (roots.length === 1) return this.groups(roots[0]);
            return roots.map((p) => this.node(path.basename(p.root), 'project', 'folder-library',
                vscode.TreeItemCollapsibleState.Expanded, { project: p }));
        }
        if (node.kind === 'project') return this.groups(node.project);
        if (node.kind === 'group') return this.dirs(node.project, node.prefix);
        if (node.kind === 'dir') return this.decls(node.project, node.prefix);
        if (node.kind === 'database') return this.tables(node.project);
        return [];
    }

    /** database/ — ro'yxatdagi jadvallar */
    tables(project) {
        return [...project.schemas.keys()].sort().map((rel) => {
            const parts = rel.split('/');
            const n = this.node(parts[parts.length - 1].replace(/\.bekdb$/, ''), 'table', 'table', vscode.TreeItemCollapsibleState.None, { project, rel });
            n.item.description = `${parts[1]}.${parts[2]}`;
            const uri = project.uris.get(rel);
            n.item.resourceUri = uri;
            n.item.command = { command: 'vscode.open', title: 'Ochish', arguments: [uri] };
            return n;
        });
    }

    groups(project) {
        const out = [];
        const rels = [...project.files.keys()];
        if (project.schemas && project.schemas.size) {
            const n = this.node('database', 'database', 'database', vscode.TreeItemCollapsibleState.Collapsed, { project });
            n.item.description = `${project.schemas.size} jadval`;
            out.push(n);
        }
        // Ildizdagi fayllar (Main.bek)
        for (const rel of rels.filter((r) => !r.includes('/')).sort()) {
            out.push(this.declNode(project, rel));
        }
        if (rels.some((r) => r.startsWith('core/'))) {
            out.push(this.node('core', 'group', 'library', vscode.TreeItemCollapsibleState.Collapsed, { project, prefix: 'core/' }));
        }
        for (const f of project.features()) {
            const n = this.node(f, 'group', 'package', vscode.TreeItemCollapsibleState.Collapsed, { project, prefix: `feature/${f}/` });
            n.item.description = `${rels.filter((r) => r.startsWith(`feature/${f}/`)).length} fayl`;
            out.push(n);
        }
        if (rels.some((r) => r.startsWith('test/'))) {
            out.push(this.node('test', 'group', 'beaker', vscode.TreeItemCollapsibleState.Collapsed, { project, prefix: 'test/' }));
        }
        return out;
    }

    dirs(project, prefix) {
        const dirs = new Map();
        for (const rel of project.files.keys()) {
            if (!rel.startsWith(prefix)) continue;
            const rest = rel.slice(prefix.length);
            const dir = rest.includes('/') ? rest.slice(0, rest.lastIndexOf('/')) : '';
            if (!dirs.has(dir)) dirs.set(dir, 0);
            dirs.set(dir, dirs.get(dir) + 1);
        }
        const sorted = [...dirs.keys()].sort((a, b) => {
            const ia = DIR_ORDER.indexOf(a), ib = DIR_ORDER.indexOf(b);
            return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
        });
        const out = [];
        for (const d of sorted) {
            if (d === '') {
                out.push(...this.decls(project, prefix));
                continue;
            }
            const n = this.node(d, 'dir', 'folder', vscode.TreeItemCollapsibleState.Collapsed, { project, prefix: `${prefix}${d}/` });
            n.item.description = String(dirs.get(d));
            out.push(n);
        }
        return out;
    }

    decls(project, prefix) {
        return [...project.files.keys()]
            .filter((r) => r.startsWith(prefix) && !r.slice(prefix.length).includes('/'))
            .sort()
            .map((rel) => this.declNode(project, rel));
    }

    declNode(project, rel) {
        const file = project.files.get(rel);
        const d = file.decls[0];
        const base = path.posix.basename(rel, '.bek');
        // Errors.bek / Enums.bek / Events.bek — bir nechta e'lon: fayl nomi va soni ko'rsatiladi
        if (GROUP_FILES[base]) {
            const n = this.node(`${base}.bek`, 'decl', GROUP_FILES[base][0], vscode.TreeItemCollapsibleState.None, { project, rel });
            n.item.description = `${file.decls.length} ta ${GROUP_FILES[base][1]}`;
            n.item.tooltip = new vscode.MarkdownString(file.decls.map((x) => `\`${x.name}\``).join(' · '));
            const uri = project.uris.get(rel);
            n.item.resourceUri = uri;
            n.item.command = { command: 'vscode.open', title: 'Ochish', arguments: [uri] };
            return n;
        }
        const label = d ? d.name : path.posix.basename(rel);
        const role = d ? (d.role || d.kind) : null;
        const n = this.node(label, 'decl', ROLE_ICONS[role] || 'file-code', vscode.TreeItemCollapsibleState.None, { project, rel });
        n.item.description = role ? (d.role ? `@${d.role}` : d.kind) : '';
        n.item.tooltip = new vscode.MarkdownString(`\`${rel}\`${d && d.doc ? `\n\n${d.doc}` : ''}`);
        const uri = project.uris.get(rel);
        n.item.resourceUri = uri;
        n.item.command = {
            command: 'vscode.open',
            title: 'Ochish',
            arguments: [uri, { selection: d ? new vscode.Range(d.line, d.character, d.line, d.character + d.name.length) : undefined }],
        };
        return n;
    }

    node(label, kind, icon, state, extra) {
        const item = new vscode.TreeItem(label, state);
        item.iconPath = new vscode.ThemeIcon(icon);
        item.contextValue = `beklang.${kind}`;
        return { kind, item, ...extra };
    }
}

// ---------------------------------------------------------------------------
// HTTP yo'llar
// ---------------------------------------------------------------------------

/** Controller faylidan yo'llarni o'qiydi: har bog'lanish (`get -> GetUser;`) — bitta yo'l. */
function routesOf(text, parsed, prefix) {
    const head = text.slice(0, text.search(/^\s*unit\s/m));
    const ctlMatch = head.match(/@Controller\(\s*"([^"]*)"\s*\)/) || head.match(/@Controller\b/);
    if (!ctlMatch) return [];
    const base = ctlMatch[1] || '';
    const classAccess = accessOf(head);
    const out = [];
    for (const b of parsed.bindings || []) {
        const http = b.annotationText.match(/@(Get|Post|Put|Patch|Delete)\b(?:\(\s*"([^"]*)"\s*\))?/);
        if (!http) continue;
        out.push({
            method: http[1].toUpperCase(),
            path: joinPath(prefix, base, http[2] || ''),
            handler: b.name,
            usecase: b.target,
            line: b.line,
            character: b.character,
            access: accessOf(b.annotationText) || classAccess || 'auth',
            doc: b.doc || '',
        });
    }
    return out;
}

function accessOf(text) {
    if (/@Public\b/.test(text)) return '@Public';
    const roles = text.match(/@Roles\(([^)]*)\)/);
    if (roles) return roles[1].replace(/"/g, '').replace(/\s+/g, '');
    if (/@Authenticated\b/.test(text)) return '@Authenticated';
    const custom = [...text.matchAll(/@([A-Z]\w*)/g)].map((m) => m[1])
        .filter((a) => !/^(Get|Post|Put|Patch|Delete|Status|RateLimit|Use|Controller|Permission|Deprecated|Idempotent|Redirect)$/.test(a));
    return custom.length ? '@' + custom.join(' @') : null;
}

function joinPath(...parts) {
    const p = parts.filter(Boolean).join('/').replace(/\/+/g, '/');
    return (p.startsWith('/') ? p : '/' + p).replace(/(.)\/$/, '$1');
}

function serverPrefix(root) {
    const text = (() => { try { return fs.readFileSync(path.join(root, 'env', 'default.toml'), 'utf8'); } catch { return ''; } })();
    const section = text.match(/\[server\]([\s\S]*?)(\n\[|$)/);
    const m = section && section[1].match(/^\s*prefix\s*=\s*"([^"]*)"/m);
    return m ? m[1] : '';
}

class RoutesTree {
    constructor(projects) {
        this.projects = projects;
        this._emitter = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._emitter.event;
    }

    refresh() { this._emitter.fire(); }

    getTreeItem(node) { return node.item; }

    getChildren(node) {
        if (node) return node.children || [];
        const out = [];
        for (const project of this.projects.values()) {
            const prefix = serverPrefix(project.root);
            for (const [rel, file] of [...project.files].sort((a, b) => a[0].localeCompare(b[0]))) {
                const d = file.decls[0];
                if (!d || d.role !== 'Controller') continue;
                const uri = project.uris.get(rel);
                const routes = routesOf(readText(uri), file, prefix);
                if (!routes.length) continue;
                const group = new vscode.TreeItem(d.name, vscode.TreeItemCollapsibleState.Expanded);
                group.iconPath = new vscode.ThemeIcon('globe');
                group.description = `${routes.length} yo'l`;
                const children = routes.map((r) => {
                    const it = new vscode.TreeItem(`${r.method.padEnd(6)} ${r.path}`, vscode.TreeItemCollapsibleState.None);
                    it.iconPath = new vscode.ThemeIcon('circle-filled', new vscode.ThemeColor(METHOD_COLORS[r.method] || 'foreground'));
                    it.description = r.access;
                    it.tooltip = new vscode.MarkdownString(
                        `**${r.method} ${r.path}**\n\n${r.doc ? r.doc + '\n\n' : ''}\`${d.name}.${r.handler}\` → \`${r.usecase}\` · kirish: \`${r.access}\``);
                    it.command = {
                        command: 'vscode.open',
                        title: 'Ochish',
                        arguments: [uri, { selection: new vscode.Range(r.line, r.character, r.line, r.character + r.handler.length) }],
                    };
                    return { item: it };
                });
                out.push({ item: group, children });
            }
        }
        return out;
    }
}

module.exports = { ProjectTree, RoutesTree, routesOf };
