/**
 * Self-hosted Monaco editor wrapper for Tempfile.
 *
 * Loads the AMD build from ./monaco/vs on demand, configures the JS/TS
 * language services and HTML snippets, and exposes the small editor API the
 * app uses (getValue/setValue/setLanguage/focus/destroy).
 */
const MONACO_VS_PATH = new URL('./monaco/vs', import.meta.url).href;
let monacoPromise = null;
let configured = false;
let snippetsRegistered = false;

const HTML5_BOILERPLATE = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '    <meta charset="UTF-8">',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '    <title>${1:Document}</title>',
    '</head>',
    '<body>',
    '    $0',
    '</body>',
    '</html>',
].join('\n');

const HTML_SNIPPETS = [
    { label: 'html:5', template: HTML5_BOILERPLATE, detail: 'HTML5 boilerplate' },
    { label: 'link:css', template: '<link rel="stylesheet" href="$1">$0', detail: 'Stylesheet link' },
    { label: 'script:src', template: '<script src="$1"></script>$0', detail: 'Script tag' },
    { label: 'img', template: '<img src="$1" alt="$2">$0', detail: 'Image' },
    { label: 'a', template: '<a href="$1">$2</a>$0', detail: 'Link' },
    { label: 'form', template: '<form action="$1" method="post">\n    $2\n</form>$0', detail: 'Form' },
    { label: 'input', template: '<input type="text" name="$1" id="$2">$0', detail: 'Input' },
    { label: 'div', template: '<div class="$1">\n    $2\n</div>$0', detail: 'Div' },
    { label: 'ul', template: '<ul>\n    <li>$1</li>\n</ul>$0', detail: 'Unordered list' },
];

const LANGUAGE_BY_EXT = {
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
    ts: 'typescript', tsx: 'typescript',
    json: 'json', jsonc: 'json',
    html: 'html', htm: 'html',
    css: 'css', scss: 'scss', less: 'less',
    md: 'markdown', markdown: 'markdown',
    py: 'python',
    xml: 'xml', svg: 'xml',
    sql: 'sql',
    yaml: 'yaml', yml: 'yaml',
    sh: 'shell', bash: 'shell', zsh: 'shell',
    rb: 'ruby', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin',
    c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cs: 'csharp', php: 'php',
    graphql: 'graphql', gql: 'graphql',
    txt: 'plaintext', text: 'plaintext', csv: 'plaintext', tsv: 'plaintext',
    toml: 'plaintext', ini: 'plaintext', conf: 'plaintext', log: 'plaintext',
};

function languageForFilename(filename, contentType) {
    const lower = String(filename || '').toLowerCase();
    const dot = lower.lastIndexOf('.');
    const ext = dot >= 0 ? lower.slice(dot + 1) : '';
    if (LANGUAGE_BY_EXT[ext]) return LANGUAGE_BY_EXT[ext];

    const type = String(contentType || '').toLowerCase();
    if (type.startsWith('text/html')) return 'html';
    if (type.includes('json')) return 'json';
    if (type.startsWith('text/css')) return 'css';
    if (type.startsWith('text/markdown')) return 'markdown';
    if (type.startsWith('text/x-python')) return 'python';
    return 'plaintext';
}

function loadMonaco() {
    if (window.monaco) {
        configureMonaco(window.monaco);
        return Promise.resolve(window.monaco);
    }
    if (monacoPromise) return monacoPromise;

    monacoPromise = new Promise((resolve, reject) => {
        const start = () => {
            try {
                window.require.config({ paths: { vs: MONACO_VS_PATH } });
                window.require(['vs/editor/editor.main'], () => {
                    if (!window.monaco) {
                        reject(new Error('Monaco did not initialize'));
                        return;
                    }
                    configureMonaco(window.monaco);
                    resolve(window.monaco);
                }, reject);
            } catch (err) {
                reject(err);
            }
        };

        if (window.require) {
            start();
            return;
        }

        const script = document.createElement('script');
        script.src = `${MONACO_VS_PATH}/loader.js`;
        script.onload = start;
        script.onerror = () => reject(new Error('Could not load the Monaco loader'));
        document.head.appendChild(script);
    }).catch((err) => {
        monacoPromise = null;
        throw err;
    });

    return monacoPromise;
}

function configureMonaco(monaco) {
    if (configured) return;
    configured = true;

    monaco.editor.defineTheme('tempfile-paper', {
        base: 'vs',
        inherit: true,
        rules: [],
        colors: {
            'editor.background': '#faf8f5',
            'editor.foreground': '#2d2d2d',
            'editorGutter.background': '#f5f2ec',
            'editorLineNumber.foreground': '#aaa',
            'editorLineNumber.activeForeground': '#6c5ce7',
            'editor.lineHighlightBackground': '#f0eeea',
            'editor.selectionBackground': '#dcd6ff',
            'editor.inactiveSelectionBackground': '#e8e4ff',
            'editorCursor.foreground': '#2d2d2d',
            'editorWidget.background': '#ffffff',
            'editorWidget.border': '#d8d2c4',
            'editorSuggestWidget.background': '#ffffff',
            'editorSuggestWidget.border': '#d8d2c4',
            'editorSuggestWidget.foreground': '#2d2d2d',
            'editorSuggestWidget.selectedBackground': '#e8e4ff',
            'editorSuggestWidget.selectedForeground': '#2d2d2d',
            'editorSuggestWidget.highlightForeground': '#6c5ce7',
            'editorSuggestWidget.focusHighlightForeground': '#6c5ce7',
            'editorHoverWidget.background': '#ffffff',
            'editorHoverWidget.border': '#d8d2c4',
            'scrollbarSlider.background': '#d8d2c480',
            'scrollbarSlider.hoverBackground': '#c9c3b8',
        },
    });

    const ts = monaco.languages.typescript;
    const compilerOptions = {
        target: ts.ScriptTarget.ES2020,
        allowNonTsExtensions: true,
        allowJs: true,
        lib: ['es2020', 'dom'],
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.NodeJs,
        jsx: ts.JsxEmit.React,
    };
    ts.javascriptDefaults.setCompilerOptions(compilerOptions);
    ts.typescriptDefaults.setCompilerOptions(compilerOptions);
    ts.javascriptDefaults.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false });
    ts.typescriptDefaults.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false });

    registerHtmlSnippets(monaco);
}

function registerHtmlSnippets(monaco) {
    if (snippetsRegistered) return;
    snippetsRegistered = true;

    monaco.languages.registerCompletionItemProvider('html', {
        triggerCharacters: ['!', ':', '-'],
        provideCompletionItems(model, position) {
            const line = model.getLineContent(position.lineNumber);
            const before = line.slice(0, position.column - 1);

            if (/(^|\s)!$/.test(before)) {
                const lastOpen = before.lastIndexOf('<');
                const lastClose = before.lastIndexOf('>');
                if (lastOpen > lastClose) return { suggestions: [] };
                return {
                    suggestions: [{
                        label: '!',
                        kind: monaco.languages.CompletionItemKind.Snippet,
                        detail: 'HTML5 boilerplate',
                        documentation: 'Insert a complete HTML5 document',
                        insertText: HTML5_BOILERPLATE,
                        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                        range: new monaco.Range(
                            position.lineNumber,
                            position.column - 1,
                            position.lineNumber,
                            position.column
                        ),
                        sortText: '0000',
                    }],
                };
            }

            const match = before.match(/[\w:-]+$/);
            if (!match) return { suggestions: [] };
            const startColumn = position.column - match[0].length;
            const range = new monaco.Range(
                position.lineNumber,
                startColumn,
                position.lineNumber,
                position.column
            );
            const suggestions = HTML_SNIPPETS
                .filter((snippet) => snippet.label.startsWith(match[0]))
                .map((snippet) => ({
                    label: snippet.label,
                    kind: monaco.languages.CompletionItemKind.Snippet,
                    detail: snippet.detail,
                    insertText: snippet.template,
                    insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                    range,
                }));
            return { suggestions };
        },
    });
}

async function createEditor({ parent, doc, filename, contentType, onChange }) {
    const monaco = await loadMonaco();
    const language = languageForFilename(filename, contentType);
    const editor = monaco.editor.create(parent, {
        value: doc,
        language,
        theme: 'tempfile-paper',
        automaticLayout: true,
        fixedOverflowWidgets: true,
        minimap: { enabled: false },
        fontFamily: '"JetBrains Mono", ui-monospace, "Cascadia Code", "Source Code Pro", Menlo, Consolas, monospace',
        fontSize: 14,
        lineHeight: 20,
        fontLigatures: false,
        wordWrap: 'on',
        scrollBeyondLastLine: false,
        lineNumbersMinChars: 3,
        renderLineHighlight: 'all',
        padding: { top: 10, bottom: 10 },
        quickSuggestions: { other: true, comments: false, strings: true },
        suggestOnTriggerCharacters: true,
        acceptSuggestionOnEnter: 'on',
        tabCompletion: 'on',
        suggest: { showWords: true },
        scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
    });

    const subscription = editor.onDidChangeModelContent(() => {
        if (onChange) onChange();
    });

    return {
        editor,
        getValue: () => editor.getValue(),
        setValue: (text) => editor.setValue(text),
        setLanguage: (nextFilename, nextContentType) => {
            const model = editor.getModel();
            if (model) {
                monaco.editor.setModelLanguage(model, languageForFilename(nextFilename, nextContentType));
            }
        },
        focus: () => editor.focus(),
        layout: () => editor.layout(),
        destroy: () => {
            subscription.dispose();
            const model = editor.getModel();
            editor.dispose();
            if (model) model.dispose();
        },
    };
}

export { createEditor };
