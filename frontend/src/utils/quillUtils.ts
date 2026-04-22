const TOOLTIP_MAP: Array<{ selector: string; title: string }> = [
    { selector: 'button.ql-bold', title: 'In đậm' },
    { selector: 'button.ql-italic', title: 'In nghiêng' },
    { selector: 'button.ql-underline', title: 'Gạch chân' },
    { selector: 'button.ql-strike', title: 'Gạch ngang' },
    { selector: 'button.ql-clean', title: 'Xóa định dạng' },
    { selector: 'button.ql-link', title: 'Chèn liên kết' },
    { selector: 'button.ql-blockquote', title: 'Trích dẫn' },
    { selector: 'button.ql-code-block', title: 'Khối mã' },
    { selector: 'button.ql-list[value="ordered"]', title: 'Danh sách số' },
    { selector: 'button.ql-list[value="bullet"]', title: 'Danh sách chấm' },
    { selector: 'button.ql-indent[value="-1"]', title: 'Giảm thụt lề' },
    { selector: 'button.ql-indent[value="+1"]', title: 'Tăng thụt lề' },
    { selector: 'button.ql-align[value=""]', title: 'Căn trái' },
    { selector: 'button.ql-align:not([value])', title: 'Căn trái' },
    { selector: 'button.ql-align[value="center"]', title: 'Căn giữa' },
    { selector: 'button.ql-align[value="right"]', title: 'Căn phải' },
    { selector: 'button.ql-align[value="justify"]', title: 'Căn đều' },
    { selector: 'button.ql-table', title: 'Chèn bảng' },
    { selector: 'button.ql-table-options', title: 'Tùy chọn bảng' },
    { selector: 'button.ql-table-border', title: 'Bảng có viền' },
    { selector: 'button.ql-table-no-border', title: 'Bảng không viền' },
    { selector: 'button.ql-table-delete', title: 'Xóa bảng' },
    { selector: '.ql-picker.ql-font .ql-picker-label', title: 'Phông chữ' },
    { selector: '.ql-picker.ql-size .ql-picker-label', title: 'Cỡ chữ' },
    { selector: '.ql-picker.ql-color .ql-picker-label', title: 'Màu chữ' },
    { selector: '.ql-picker.ql-background .ql-picker-label', title: 'Màu nền' },
    { selector: '.ql-picker.ql-lineheight .ql-picker-label', title: 'Giãn dòng' },
];

const attachToolbarTooltips = (editorId?: string) => {
    const toolbarSelector = editorId ? `#${editorId} .ql-toolbar` : '.ql-toolbar';
    const toolbars = document.querySelectorAll(toolbarSelector);

    toolbars.forEach((toolbar) => {
        const toolbarEl = toolbar as HTMLElement;
        if (toolbarEl.dataset.tooltipInit === '1') return;

        TOOLTIP_MAP.forEach(({ selector, title }) => {
            const nodes = toolbarEl.querySelectorAll(selector);
            nodes.forEach((node) => {
                (node as HTMLElement).setAttribute('title', title);
                (node as HTMLElement).setAttribute('aria-label', title);
            });
        });

        toolbarEl.dataset.tooltipInit = '1';
    });
};

const lastSelectedTableCellByEditorRoot = new WeakMap<HTMLElement, HTMLElement>();
let tableSelectionTrackingAttached = false;

const ensureGlobalTableSelectionTracking = () => {
    if (tableSelectionTrackingAttached || typeof document === 'undefined') return;

    const remember = () => {
        const nativeSel = window.getSelection();
        if (!nativeSel || nativeSel.rangeCount === 0) return;

        const range = nativeSel.getRangeAt(0);
        const candidates: Array<Node | null> = [
            nativeSel.anchorNode,
            nativeSel.focusNode,
            range.commonAncestorContainer,
        ];

        for (const node of candidates) {
            if (!node) continue;
            const host = node.nodeType === Node.ELEMENT_NODE
                ? (node as Element)
                : node.parentElement;
            const cell = host?.closest('td,th') as HTMLElement | null;
            if (!cell) continue;
            const editorRoot = cell.closest('.ql-editor') as HTMLElement | null;
            if (!editorRoot) continue;
            lastSelectedTableCellByEditorRoot.set(editorRoot, cell);
            return;
        }
    };

    document.addEventListener('selectionchange', remember, true);
    tableSelectionTrackingAttached = true;
};

if (typeof document !== 'undefined') {
    ensureGlobalTableSelectionTracking();
}

const getCurrentTableElement = (quill: any): HTMLTableElement | null => {
    try {
        const range = quill.getSelection?.(true);
        if (range) {
            const [leaf] = quill.getLeaf?.(range.index) ?? [];
            const node = (leaf?.domNode as Node | undefined) ?? null;
            const host = node?.nodeType === Node.ELEMENT_NODE
                ? (node as Element)
                : node?.parentElement;
            const table = host?.closest('table.quill-better-table, table') as HTMLTableElement | null;
            if (table) return table;
        }
    } catch {
        // noop
    }

    const root = quill?.root as HTMLElement | undefined;
    if (!root) return null;
    const allTables = Array.from(root.querySelectorAll('table.quill-better-table, table')) as HTMLTableElement[];
    if (!allTables.length) return null;

    const candidateTables = allTables.filter((table) => {
        const vnLayout = table.getAttribute('data-vn-layout');
        return vnLayout !== 'sig-table' && !table.classList.contains('vn-signature-table');
    });

    const betterTables = candidateTables.filter((table) => table.classList.contains('quill-better-table'));
    if (betterTables.length > 0) return betterTables[betterTables.length - 1] ?? null;
    if (candidateTables.length > 0) return candidateTables[candidateTables.length - 1] ?? null;
    return allTables[allTables.length - 1] ?? null;
};

const getCurrentLiteTableElement = (quill: any): HTMLElement | null => {
    try {
        const range = quill.getSelection?.(true);
        if (range) {
            const [leaf] = quill.getLeaf?.(range.index) ?? [];
            const node = (leaf?.domNode as Node | undefined) ?? null;
            const host = node?.nodeType === Node.ELEMENT_NODE
                ? (node as Element)
                : node?.parentElement;
            const liteTable = host?.closest('table.vn-editor-table') as HTMLElement | null;
            if (liteTable) return liteTable;
        }
    } catch {
        // noop
    }

    const root = quill?.root as HTMLElement | undefined;
    if (!root) return null;
    // Look for both real tables and any table that looks like our fallback
    const allLiteTables = root.querySelectorAll('table.vn-editor-table, table[data-vn-lite-table], table[data-vn-lite-cols]');
    return (allLiteTables[allLiteTables.length - 1] as HTMLElement | undefined) ?? null;
};

const getCurrentTableTarget = (quill: any): HTMLElement | null => {
    const betterTable = getCurrentTableElement(quill);
    if (betterTable) return betterTable;
    return getCurrentLiteTableElement(quill);
};

const getCurrentTableCellElement = (quill: any): HTMLElement | null => {
    const root = quill?.root as HTMLElement | undefined;
    if (!root) return null;

    ensureGlobalTableSelectionTracking();

    // Prefer native selection because Quill index can desync for DOM-managed tables.
    try {
        const nativeSel = window.getSelection();
        if (nativeSel && nativeSel.rangeCount > 0) {
            const nativeRange = nativeSel.getRangeAt(0);
            const candidates: Array<Node | null> = [
                nativeSel.anchorNode,
                nativeSel.focusNode,
                nativeRange.commonAncestorContainer,
            ];

            for (const node of candidates) {
                if (!node) continue;
                const host = node.nodeType === Node.ELEMENT_NODE
                    ? (node as Element)
                    : node.parentElement;
                const cell = host?.closest('td,th') as HTMLElement | null;
                if (cell && root.contains(cell)) return cell;
            }
        }
    } catch {
        // noop
    }

    // Fallback to Quill selection API.
    try {
        const rememberedCell = lastSelectedTableCellByEditorRoot.get(root);
        if (rememberedCell && root.contains(rememberedCell)) return rememberedCell;

        const range = quill.getSelection?.(true);
        if (!range) return null;
        const [leaf] = quill.getLeaf?.(range.index) ?? [];
        const node = (leaf?.domNode as Node | undefined) ?? null;
        const host = node?.nodeType === Node.ELEMENT_NODE
            ? (node as Element)
            : node?.parentElement;
        const cell = (host?.closest('td,th') as HTMLElement | null) ?? null;
        if (cell && root.contains(cell)) return cell;
    } catch {
        // noop
    }

    return null;
};

const normalizeAlignValue = (value: any): 'left' | 'center' | 'right' | 'justify' => {
    if (value === '' || value === false || value == null) return 'left';
    if (value === 'center' || value === 'right' || value === 'justify') return value;
    return 'left';
};

const applyAlignmentToTableCell = (cell: HTMLElement, align: 'left' | 'center' | 'right' | 'justify') => {
    cell.style.setProperty('text-align', align, 'important');

    // Keep block children aligned too so pasted/templated nested nodes stay consistent.
    const nodes = cell.querySelectorAll('p,div,h1,h2,h3,h4,h5,h6,li,blockquote,span');
    nodes.forEach((node) => {
        (node as HTMLElement).style.setProperty('text-align', align, 'important');
    });
};

const applyAlignmentToSelectedBlocksInCell = (cell: HTMLElement, align: 'left' | 'center' | 'right' | 'justify'): boolean => {
    try {
        const nativeSel = window.getSelection();
        if (!nativeSel || nativeSel.rangeCount === 0) return false;
        const range = nativeSel.getRangeAt(0);
        if (!cell.contains(range.commonAncestorContainer)) return false;

        const blocks = Array.from(cell.querySelectorAll('p,div,li,blockquote,h1,h2,h3,h4,h5,h6')) as HTMLElement[];
        const hitBlocks = blocks.filter((block) => {
            try {
                return range.intersectsNode(block);
            } catch {
                return false;
            }
        });

        if (hitBlocks.length === 0) return false;
        hitBlocks.forEach((block) => {
            block.style.setProperty('text-align', align, 'important');
        });
        return true;
    } catch {
        return false;
    }
};

type TableBorderMode = 'all' | 'none';

const applyTableBorderMode = (table: HTMLElement, mode: TableBorderMode) => {
    table.dataset.tableBorderMode = mode;

    table.classList.remove('ql-table-border', 'table-border-all', 'table-border-none', 'table-border-outer', 'table-border-inner');
    table.classList.add(mode === 'all' ? 'table-border-all' : 'table-border-none');

};

const ensureCurrentTableElement = (quill: any): Promise<HTMLElement | null> => {
    const existing = getCurrentTableTarget(quill);
    if (existing) return Promise.resolve(existing);
    return Promise.resolve(null);
};

/** Toggle table border visibility */
export const toggleTableBorder = (quill: any) => {
    const table = getCurrentTableTarget(quill) as HTMLElement | null;
    if (!table) return;

    const cells = table.querySelectorAll('td, th');
    const hasVisibleBorder = cells[0] && window.getComputedStyle(cells[0] as HTMLElement).borderStyle !== 'none';

    if (hasVisibleBorder) {
        // Remove borders
        table.style.border = 'none';
        cells.forEach((cell) => {
            (cell as HTMLElement).style.border = 'none';
        });
        console.log('[Table] Borders hidden');
    } else {
        // Show borders
        table.style.border = '1px solid #bcc6d1';
        cells.forEach((cell) => {
            (cell as HTMLElement).style.border = '1px solid #bcc6d1';
        });
        console.log('[Table] Borders shown');
    }
};

/** Apply alignment in current table cell; fallback to Quill block alignment outside tables. */
export const applyTableAwareAlignment = (quill: any, value: any) => {
    const align = normalizeAlignValue(value);
    const cell = getCurrentTableCellElement(quill);

    if (cell) {
        const appliedBySelection = applyAlignmentToSelectedBlocksInCell(cell, align);
        if (!appliedBySelection) {
            applyAlignmentToTableCell(cell, align);
        }
        console.log('[Table] Cell alignment set:', align);
        return;
    }

    if (!quill || typeof quill.format !== 'function') return;
    if (align === 'left') {
        quill.format('align', false, 'user');
    } else {
        quill.format('align', align, 'user');
    }
};

// Track last table insert to prevent rapid duplicate calls
let lastTableInsertTime = 0;

const ensureTableClipboardMatchers = (quill: any) => {
    if (!quill || (quill as any).__vnTableMatcherReady) return;
    try {
        const clipboard = quill.getModule?.('clipboard');
        if (!clipboard) return;
        ['TABLE', 'TBODY', 'TR', 'TD', 'TH'].forEach((tag) => {
            clipboard.addMatcher(tag, (_node: any, delta: any) => delta);
        });
        (quill as any).__vnTableMatcherReady = true;
    } catch {
        // noop
    }
};

export const insertTableWithDefaultBorder = (quill: any, rows = 3, cols = 3, showBorder = true, savedCursorIndex?: number, savedRange?: Range | null) => {
    // Guard: prevent duplicate calls within 200ms
    const now = Date.now();
    if (now - lastTableInsertTime < 200) {
        console.log('[Table Insert] Skipped - called too rapidly');
        return;
    }
    lastTableInsertTime = now;

    const safeRows = Math.max(1, Math.min(30, Number(rows) || 0));
    const safeCols = Math.max(1, Math.min(12, Number(cols) || 0));
    if (!quill || !safeRows || !safeCols) return;

    console.log('[Table Insert] Starting - rows:', safeRows, 'cols:', safeCols, 'showBorder:', showBorder);

    try {
        ensureTableClipboardMatchers(quill);

        const cellBorder = showBorder ? '1px solid #bcc6d1' : 'none';
        const tableBorder = showBorder ? '1px solid #bcc6d1' : 'none';
        const borderClass = showBorder ? 'table-border-all' : 'table-border-none';

        const rowHtml = Array.from({ length: safeRows }, () => {
            const cells = Array.from({ length: safeCols }, () => {
                const cellStyle = `min-height:60px;padding:12px;border:${cellBorder};background:#fff;vertical-align:top;text-align:left;`;
                return `<td style="${cellStyle}"><br></td>`;
            }).join('');
            return `<tr>${cells}</tr>`;
        }).join('');

        const tableStyle = `width:100%;border-collapse:collapse;margin:12px 0;border:${tableBorder};background:#fff;`;
        const tableHtml = `<table class="vn-editor-table ${borderClass}" data-vn-lite-table="1" data-vn-lite-cols="${safeCols}" data-table-border-mode="${showBorder ? 'all' : 'none'}" style="${tableStyle}"><tbody>${rowHtml}</tbody></table>`;

        console.log('[Table Insert] Table HTML length:', tableHtml.length);

        const root = quill.root as HTMLElement | undefined;
        if (!root) return;

        // Determine cursor position:
        // 1. Try current Quill selection
        // 2. If selection is at index 0 and we have a savedCursorIndex > 0, prefer saved
        // 3. Fallback to savedCursorIndex
        // 4. Last resort: end of document
        const selection = quill.getSelection(true);
        let cursorIndex: number;
        if (selection && selection.index > 0) {
            cursorIndex = selection.index;
        } else if (savedCursorIndex != null && savedCursorIndex > 0) {
            cursorIndex = savedCursorIndex;
        } else if (selection) {
            cursorIndex = selection.index; // index 0 is still valid if user really is at top
        } else {
            cursorIndex = Math.max(0, quill.getLength() - 1);
        }

        console.log('[Table Insert] Cursor at index:', cursorIndex, '(savedCursorIndex:', savedCursorIndex, ', selectionIndex:', selection?.index, ')');

        const tableCountBefore = root.querySelectorAll('table').length;

        quill.focus();
        // Restore cursor position after focus (focus may reset it to top)
        quill.setSelection(cursorIndex, 0, 'silent');
        quill.clipboard.dangerouslyPasteHTML(cursorIndex, `${tableHtml}<p><br></p>`, 'user');

        const tableCountAfter = root.querySelectorAll('table').length;
        if (tableCountAfter > tableCountBefore) {
            const nextIndex = Math.min(Math.max(0, quill.getLength() - 1), cursorIndex + 1);
            quill.setSelection(nextIndex, 0, 'silent');
            console.log('[Table Insert] Inserted via clipboard API');
            console.log('[Table Insert] Insert completed successfully');
            return;
        }

        // Fallback: Quill stripped table tags during clipboard parsing.
        // Insert directly into DOM while temporarily disconnecting Quill observer.
        console.log('[Table Insert] Clipboard stripped table, using DOM fallback');

        const anchorId = `vn-table-anchor-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        const wrapper = document.createElement('div');
        wrapper.innerHTML = `${tableHtml}<p data-vn-table-anchor="${anchorId}"><br></p>`;

        const observer = (quill as any)?.scroll?.observer as MutationObserver | undefined;
        const observerConfig = {
            attributes: true,
            characterData: true,
            characterDataOldValue: true,
            childList: true,
            subtree: true,
        };

        let inserted = false;
        try {
            observer?.disconnect?.();

            // Strategy 1: Use saved native Range if available (most reliable for position)
            if (savedRange && root.contains(savedRange.commonAncestorContainer)) {
                const rangeHost = savedRange.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
                    ? (savedRange.commonAncestorContainer as Element)
                    : savedRange.commonAncestorContainer.parentElement;
                const blockHost = rangeHost?.closest('p,div,li,blockquote,h1,h2,h3,h4,h5,h6,td,th') as HTMLElement | null;
                if (blockHost?.parentNode && root.contains(blockHost)) {
                    const parent = blockHost.parentNode;
                    const ref: ChildNode | null = blockHost.nextSibling;
                    while (wrapper.firstChild) {
                        const node = wrapper.firstChild;
                        parent.insertBefore(node, ref);
                    }
                    inserted = true;
                    console.log('[Table Insert] DOM fallback used savedRange');
                }
            }

            // Strategy 2: Use Quill's leaf at cursorIndex
            if (!inserted) {
                let blockHost: HTMLElement | null = null;
                try {
                    const [leaf] = quill.getLeaf?.(cursorIndex) ?? [];
                    const domNode = (leaf?.domNode as Node | undefined) ?? null;
                    const host = domNode?.nodeType === Node.ELEMENT_NODE
                        ? (domNode as Element)
                        : domNode?.parentElement;
                    blockHost = (host?.closest('p,div,li,blockquote,h1,h2,h3,h4,h5,h6') as HTMLElement | null) ?? null;
                } catch {
                    // noop
                }

                if (blockHost?.parentNode) {
                    const parent = blockHost.parentNode;
                    const ref: ChildNode | null = blockHost.nextSibling;
                    while (wrapper.firstChild) {
                        const node = wrapper.firstChild;
                        parent.insertBefore(node, ref);
                    }
                    inserted = true;
                }
            }

            if (!inserted) {
                while (wrapper.firstChild) {
                    root.appendChild(wrapper.firstChild);
                }
            }
        } finally {
            try {
                observer?.observe?.(root, observerConfig as any);
            } catch {
                // noop
            }
        }

        // Place native caret at anchor paragraph after inserted table
        const anchor = root.querySelector(`p[data-vn-table-anchor="${anchorId}"]`) as HTMLElement | null;
        if (anchor) {
            const nativeSel = window.getSelection();
            if (nativeSel) {
                const range = document.createRange();
                range.setStart(anchor, 0);
                range.collapse(true);
                nativeSel.removeAllRanges();
                nativeSel.addRange(range);
            }
            anchor.removeAttribute('data-vn-table-anchor');
        }

        console.log('[Table Insert] Insert completed successfully');
    } catch (e) {
        console.log('[Table Insert] Error:', e);
    }
};

/**
 * Show modal để người dùng chọn số dòng/cột cho bảng với cell selection grid
 * Returns promise with { rows, cols, showBorder } hoặc null nếu cancel
 */
export const showTablePickerModal = (): Promise<{ rows: number; cols: number; showBorder: boolean } | null> => {
    return new Promise((resolve) => {
        const modal = document.createElement('div');
        modal.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0,0,0,0.5);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 10000;
        `;

        const dialog = document.createElement('div');
        dialog.style.cssText = `
            background: white;
            border-radius: 8px;
            padding: 24px;
            width: 90%;
            max-width: 500px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            max-height: 80vh;
            overflow-y: auto;
        `;

        const content = document.createElement('div');
        
        const title = document.createElement('h3');
        title.textContent = 'Tạo bảng';
        title.style.cssText = `margin: 0 0 16px 0; font-size: 16px; font-weight: 600;`;
        content.appendChild(title);

        // Row input
        const rowDiv = document.createElement('div');
        rowDiv.style.cssText = `margin-bottom: 12px;`;
        const rowLabel = document.createElement('label');
        rowLabel.style.cssText = `display: block; margin-bottom: 6px; font-size: 14px; font-weight: 500;`;
        rowLabel.textContent = 'Số dòng';
        const rowInput = document.createElement('input');
        rowInput.type = 'number';
        rowInput.min = '1';
        rowInput.max = '50';
        rowInput.value = '3';
        rowInput.style.cssText = `width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px; font-size: 14px; box-sizing: border-box;`;
        rowDiv.appendChild(rowLabel);
        rowDiv.appendChild(rowInput);
        content.appendChild(rowDiv);

        // Col input
        const colDiv = document.createElement('div');
        colDiv.style.cssText = `margin-bottom: 16px;`;
        const colLabel = document.createElement('label');
        colLabel.style.cssText = `display: block; margin-bottom: 6px; font-size: 14px; font-weight: 500;`;
        colLabel.textContent = 'Số cột';
        const colInput = document.createElement('input');
        colInput.type = 'number';
        colInput.min = '1';
        colInput.max = '20';
        colInput.value = '3';
        colInput.style.cssText = `width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px; font-size: 14px; box-sizing: border-box;`;
        colDiv.appendChild(colLabel);
        colDiv.appendChild(colInput);
        content.appendChild(colDiv);

        // Grid preview
        const gridLabel = document.createElement('label');
        gridLabel.style.cssText = `display: block; margin-bottom: 8px; font-size: 14px; font-weight: 500;`;
        gridLabel.textContent = 'Xem trước';
        content.appendChild(gridLabel);

        const gridPreview = document.createElement('div');
        gridPreview.style.cssText = `
            display: grid;
            gap: 4px;
            grid-template-columns: repeat(auto-fit, minmax(30px, 1fr));
            margin-bottom: 16px;
            padding: 8px;
            border: 1px solid #e8e8e8;
            border-radius: 4px;
            background: #fafafa;
        `;
        gridPreview.id = 'table-grid-preview';
        content.appendChild(gridPreview);

        // Border checkbox
        const borderDiv = document.createElement('div');
        borderDiv.style.cssText = `margin-bottom: 20px;`;
        const borderLabel = document.createElement('label');
        borderLabel.style.cssText = `display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 14px;`;
        const borderCheckbox = document.createElement('input');
        borderCheckbox.type = 'checkbox';
        borderCheckbox.id = 'table-border';
        borderCheckbox.checked = true;
        const borderText = document.createElement('span');
        borderText.textContent = 'Hiển thị viền (bỏ dấu để PDF sạch)';
        borderLabel.appendChild(borderCheckbox);
        borderLabel.appendChild(borderText);
        borderDiv.appendChild(borderLabel);
        content.appendChild(borderDiv);

        // Buttons
        const buttonDiv = document.createElement('div');
        buttonDiv.style.cssText = `display: flex; gap: 8px; justify-content: flex-end;`;
        const cancelBtn = document.createElement('button');
        cancelBtn.textContent = 'Huỷ';
        cancelBtn.style.cssText = `padding: 8px 16px; border: 1px solid #ccc; border-radius: 4px; cursor: pointer; font-size: 14px; background: #f5f5f5;`;
        const okBtn = document.createElement('button');
        okBtn.textContent = 'Tạo bảng';
        okBtn.style.cssText = `padding: 8px 16px; border: none; border-radius: 4px; cursor: pointer; font-size: 14px; background: #1890ff; color: white;`;
        buttonDiv.appendChild(cancelBtn);
        buttonDiv.appendChild(okBtn);
        content.appendChild(buttonDiv);

        dialog.appendChild(content);
        modal.appendChild(dialog);
        document.body.appendChild(modal);

        // Grid preview state
        const updateGridPreview = () => {
            const rows = Math.max(1, Math.min(50, parseInt(rowInput.value) || 3));
            const cols = Math.max(1, Math.min(20, parseInt(colInput.value) || 3));
            
            gridPreview.innerHTML = '';
            gridPreview.style.gridTemplateColumns = `repeat(${cols}, minmax(30px, 1fr))`;
            
            for (let i = 0; i < rows * cols; i++) {
                const cell = document.createElement('div');
                cell.style.cssText = `
                    aspect-ratio: 1;
                    border: 1px solid #bcc6d1;
                    border-radius: 2px;
                    background: white;
                    cursor: pointer;
                    transition: background 0.2s;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 10px;
                    color: #999;
                `;
                gridPreview.appendChild(cell);
            }
        };

        // Update grid on input change
        rowInput.addEventListener('change', updateGridPreview);
        colInput.addEventListener('change', updateGridPreview);
        rowInput.addEventListener('input', updateGridPreview);
        colInput.addEventListener('input', updateGridPreview);

        // Initial grid
        updateGridPreview();

        const cleanup = () => {
            document.body.removeChild(modal);
        };

        okBtn.addEventListener('click', () => {
            const rows = Math.max(1, Math.min(50, parseInt(rowInput.value) || 3));
            const cols = Math.max(1, Math.min(20, parseInt(colInput.value) || 3));
            const showBorder = borderCheckbox.checked;
            cleanup();
            resolve({ rows, cols, showBorder });
        });

        cancelBtn.addEventListener('click', () => {
            cleanup();
            resolve(null);
        });

        // Close on Escape
        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                document.removeEventListener('keydown', handleEscape);
                cleanup();
                resolve(null);
            }
        };
        document.addEventListener('keydown', handleEscape);

        // Focus first input
        setTimeout(() => rowInput.focus(), 0);
    });
};

export const setCurrentTableBorder = (quill: any, hasBorder: boolean) => {
    ensureCurrentTableElement(quill).then((table) => {
        if (!table) return;
        applyTableBorderMode(table, hasBorder ? 'all' : 'none');
    });
};

export const setCurrentTableBorderMode = (quill: any, mode: TableBorderMode) => {
    ensureCurrentTableElement(quill).then((table) => {
        if (!table) return;
        applyTableBorderMode(table, mode);
    });
};

export const setCurrentTableWidthMode = (quill: any, mode: 'auto' | '60' | '80' | '100') => {
    ensureCurrentTableElement(quill).then((table) => {
        if (!table) return;

        if (mode === 'auto') {
            table.style.width = '';
            table.style.tableLayout = '';
            table.style.maxWidth = '100%';
            return;
        }

        table.style.width = `${mode}%`;
        table.style.maxWidth = '100%';
        if (table.tagName.toLowerCase() === 'table') {
            table.style.tableLayout = 'fixed';
        }
    });
};

export const removeCurrentTable = (quill: any) => {
    const table = getCurrentTableTarget(quill);
    if (!table) return;
    table.remove();
    quill?.update?.('user');
};

let activeTableQuickMenuCleanup: (() => void) | null = null;
let activeTableInsertGridCleanup: (() => void) | null = null;

const removeTableQuickMenu = () => {
    if (activeTableQuickMenuCleanup) {
        activeTableQuickMenuCleanup();
        activeTableQuickMenuCleanup = null;
    }
    document.querySelectorAll('.ql-table-quick-menu').forEach((node) => node.remove());
};

const removeTableInsertGridMenu = () => {
    if (activeTableInsertGridCleanup) {
        activeTableInsertGridCleanup();
        activeTableInsertGridCleanup = null;
    }
    document.querySelectorAll('.ql-table-insert-grid-menu').forEach((node) => node.remove());
};

const removeAllTableFloatingMenus = () => {
    removeTableQuickMenu();
    removeTableInsertGridMenu();
};

const FLOATING_MENU_TOGGLE_GUARD_MS = 220;

const isJustOpenedFloatingMenu = (node: HTMLElement | null): boolean => {
    if (!node) return false;
    const openedAt = Number(node.dataset.openedAt ?? 0);
    if (!Number.isFinite(openedAt) || openedAt <= 0) return false;
    return Date.now() - openedAt < FLOATING_MENU_TOGGLE_GUARD_MS;
};

const getTableToolbarTrigger = (toolbar: HTMLElement): HTMLElement | null => {
    return (
        (toolbar.querySelector('button.ql-table') as HTMLElement | null)
        ?? (toolbar.querySelector('.ql-picker.ql-table .ql-picker-label') as HTMLElement | null)
        ?? (toolbar.querySelector('.ql-table') as HTMLElement | null)
    );
};

export const toggleTableInsertGrid = (quill: any) => {
    const toolbarModule = quill?.getModule?.('toolbar');
    const toolbar = toolbarModule?.container as HTMLElement | undefined;
    if (!toolbar) return;

    // ★ Save cursor position NOW, before Quill loses focus due to toolbar click
    const selNow = quill?.getSelection?.(true);
    const savedIndex: number | undefined = selNow ? selNow.index : undefined;
    // Also save native DOM Range for more reliable DOM-level insertion
    let savedNativeRange: Range | null = null;
    try {
        const nativeSel = window.getSelection();
        if (nativeSel && nativeSel.rangeCount > 0) {
            const r = nativeSel.getRangeAt(0);
            const root = quill?.root as HTMLElement | undefined;
            if (root && root.contains(r.commonAncestorContainer)) {
                savedNativeRange = r.cloneRange();
            }
        }
    } catch { /* noop */ }

    const existing = document.querySelector('.ql-table-insert-grid-menu') as HTMLElement | null;
    if (existing) {
        if (isJustOpenedFloatingMenu(existing)) return;
        removeTableInsertGridMenu();
        return;
    }

    removeTableQuickMenu();

    const tableBtn = getTableToolbarTrigger(toolbar);
    if (!tableBtn) return;

    const menu = document.createElement('div');
    menu.className = 'ql-table-insert-grid-menu';
    menu.dataset.openedAt = String(Date.now());

    const title = document.createElement('div');
    title.className = 'ql-table-insert-grid-title';
    title.textContent = 'Chèn Bảng';

    const status = document.createElement('div');
    status.className = 'ql-table-insert-grid-status';
    status.textContent = 'Di chuột để chọn kích thước';

    const grid = document.createElement('div');
    grid.className = 'ql-table-insert-grid';

    const maxRows = 10;
    const maxCols = 8;
    let activeRows = 0;
    let activeCols = 0;

    const cells: HTMLButtonElement[] = [];

    const updateHighlight = () => {
        cells.forEach((cell) => {
            const r = Number(cell.dataset.row);
            const c = Number(cell.dataset.col);
            const isActive = r <= activeRows && c <= activeCols;
            cell.classList.toggle('active', isActive);
        });

        if (activeRows > 0 && activeCols > 0) {
            status.textContent = `${activeRows} x ${activeCols}`;
        } else {
            status.textContent = 'Di chuột để chọn kích thước';
        }
    };

    for (let r = 1; r <= maxRows; r += 1) {
        for (let c = 1; c <= maxCols; c += 1) {
            const cell = document.createElement('button');
            cell.type = 'button';
            cell.className = 'ql-table-insert-grid-cell';
            cell.dataset.row = String(r);
            cell.dataset.col = String(c);
            cell.title = `${r} x ${c}`;

            cell.addEventListener('mouseenter', () => {
                activeRows = r;
                activeCols = c;
                updateHighlight();
            });

            cell.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                insertTableWithDefaultBorder(quill, r, c, true, savedIndex, savedNativeRange);
                removeTableInsertGridMenu();
            });

            cells.push(cell);
            grid.appendChild(cell);
        }
    }

    grid.addEventListener('mouseleave', () => {
        activeRows = 0;
        activeCols = 0;
        updateHighlight();
    });

    const footer = document.createElement('button');
    footer.type = 'button';
    footer.className = 'ql-table-insert-grid-footer';
    footer.textContent = 'Chèn bảng...';
    footer.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();

        showTablePickerModal().then((result) => {
            if (!result) return;
            insertTableWithDefaultBorder(quill, result.rows, result.cols, result.showBorder, savedIndex, savedNativeRange);
            removeTableInsertGridMenu();
        });
    });

    menu.appendChild(title);
    menu.appendChild(status);
    menu.appendChild(grid);
    menu.appendChild(footer);

    const btnRect = tableBtn.getBoundingClientRect();
    const viewportPadding = 8;
    const left = Math.max(viewportPadding, Math.min(btnRect.left - 8, window.innerWidth - 280));
    const top = Math.min(btnRect.bottom + 8, window.innerHeight - 320);

    menu.style.position = 'fixed';
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.addEventListener('mousedown', (event) => event.stopPropagation());
    document.body.appendChild(menu);

    const closeMenu = (event: MouseEvent) => {
        const target = event.target as Node | null;
        if (!target || !menu.contains(target)) {
            removeTableInsertGridMenu();
        }
    };

    const closeByScroll = () => {
        removeTableInsertGridMenu();
    };

    const cleanup = () => {
        document.removeEventListener('mousedown', closeMenu, true);
        window.removeEventListener('scroll', closeByScroll, true);
        window.removeEventListener('resize', closeByScroll, true);
        if (activeTableInsertGridCleanup === cleanup) {
            activeTableInsertGridCleanup = null;
        }
    };

    if (activeTableInsertGridCleanup) activeTableInsertGridCleanup();
    activeTableInsertGridCleanup = cleanup;

    document.addEventListener('mousedown', closeMenu, true);
    window.addEventListener('scroll', closeByScroll, true);
    window.addEventListener('resize', closeByScroll, true);
};

export const toggleTableQuickMenu = (quill: any) => {
    const toolbarModule = quill?.getModule?.('toolbar');
    const toolbar = toolbarModule?.container as HTMLElement | undefined;
    if (!toolbar) return;

    // ★ Save cursor position NOW, before Quill loses focus due to toolbar click
    const selNow = quill?.getSelection?.(true);
    const savedIndex: number | undefined = selNow ? selNow.index : undefined;
    // Also save native DOM Range for more reliable DOM-level insertion
    let savedNativeRange: Range | null = null;
    try {
        const nativeSel = window.getSelection();
        if (nativeSel && nativeSel.rangeCount > 0) {
            const r = nativeSel.getRangeAt(0);
            const root = quill?.root as HTMLElement | undefined;
            if (root && root.contains(r.commonAncestorContainer)) {
                savedNativeRange = r.cloneRange();
            }
        }
    } catch { /* noop */ }

    const existing = document.querySelector('.ql-table-quick-menu') as HTMLElement | null;
    if (existing) {
        if (isJustOpenedFloatingMenu(existing)) return;
        removeTableQuickMenu();
        return;
    }

    removeTableInsertGridMenu();

    const tableBtn = getTableToolbarTrigger(toolbar);
    if (!tableBtn) return;

    const menu = document.createElement('div');
    menu.className = 'ql-table-quick-menu';
    menu.dataset.openedAt = String(Date.now());

    const actions: Array<{ label: string; icon: string; run: () => void; danger?: boolean; separator?: boolean }> = [
        { label: 'Bảng có viền (3x3)', icon: '▦', run: () => insertTableWithDefaultBorder(quill, 3, 3, true, savedIndex, savedNativeRange) },
        { label: 'Bảng không viền (3x3)', icon: '⬚', run: () => insertTableWithDefaultBorder(quill, 3, 3, false, savedIndex, savedNativeRange) },
        { label: 'Căn trái trong ô', icon: '⟸', run: () => applyTableAwareAlignment(quill, '') },
        { label: 'Căn giữa trong ô', icon: '⟺', run: () => applyTableAwareAlignment(quill, 'center') },
        { label: 'Căn phải trong ô', icon: '⟹', run: () => applyTableAwareAlignment(quill, 'right') },
        { label: 'Căn đều trong ô', icon: '≋', run: () => applyTableAwareAlignment(quill, 'justify') },
        { label: 'Bảng rộng 100%', icon: '▭', run: () => setCurrentTableWidthMode(quill, '100') },
        { label: 'Bảng rộng 80%', icon: '◫', run: () => setCurrentTableWidthMode(quill, '80') },
        { label: 'Bảng rộng 60%', icon: '▯', run: () => setCurrentTableWidthMode(quill, '60') },
        { label: 'Tự co theo nội dung', icon: '↔', run: () => setCurrentTableWidthMode(quill, 'auto') },
        { label: 'Toggle viền', icon: '⊟', run: () => toggleTableBorder(quill), separator: true },
        { label: 'Xóa bảng hiện tại', icon: '✕', run: () => removeCurrentTable(quill), danger: true },
    ];

    actions.forEach((action) => {
        if (action.separator) {
            const divider = document.createElement('div');
            divider.className = 'ql-table-quick-menu-divider';
            menu.appendChild(divider);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ql-table-quick-menu-item${action.danger ? ' danger' : ''}`;

        const icon = document.createElement('span');
        icon.className = 'ql-table-quick-menu-icon';
        icon.textContent = action.icon;

        const label = document.createElement('span');
        label.className = 'ql-table-quick-menu-label';
        label.textContent = action.label;

        btn.appendChild(icon);
        btn.appendChild(label);
        btn.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            action.run();
            removeAllTableFloatingMenus();
        });
        menu.appendChild(btn);
    });

    const btnRect = tableBtn.getBoundingClientRect();
    const viewportPadding = 8;
    const left = Math.max(viewportPadding, Math.min(btnRect.left - 10, window.innerWidth - 280));
    const top = Math.min(btnRect.bottom + 8, window.innerHeight - 260);

    menu.style.position = 'fixed';
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.addEventListener('mousedown', (event) => event.stopPropagation());
    document.body.appendChild(menu);

    const closeMenu = (event: MouseEvent) => {
        const target = event.target as Node | null;
        if (!target || !menu.contains(target)) {
            removeAllTableFloatingMenus();
        }
    };

    const closeByScroll = () => {
        removeAllTableFloatingMenus();
    };

    const cleanup = () => {
        document.removeEventListener('mousedown', closeMenu, true);
        window.removeEventListener('scroll', closeByScroll, true);
        window.removeEventListener('resize', closeByScroll, true);
        if (activeTableQuickMenuCleanup === cleanup) {
            activeTableQuickMenuCleanup = null;
        }
    };

    if (activeTableQuickMenuCleanup) activeTableQuickMenuCleanup();
    activeTableQuickMenuCleanup = cleanup;

    document.addEventListener('mousedown', closeMenu, true);
    window.addEventListener('scroll', closeByScroll, true);
    window.addEventListener('resize', closeByScroll, true);
};

/**
 * Adds search input into font/size dropdown for consistent UI and fast filtering.
 */
export const injectQuillPickerSearch = (editorId?: string) => {
    attachToolbarTooltips(editorId);

    // Select the font and size pickers within the specific editor or globally
    const selector = editorId
        ? `#${editorId} .ql-picker.ql-font, #${editorId} .ql-picker.ql-size`
        : '.ql-picker.ql-font, .ql-picker.ql-size';

    const pickers = document.querySelectorAll(selector);

    pickers.forEach((picker) => {
        const pickerEl = picker as HTMLElement;
        const isFontPicker = pickerEl.classList.contains('ql-font');
        const optionsContainer = picker.querySelector('.ql-picker-options');
        const label = picker.querySelector('.ql-picker-label');
        if (!optionsContainer || !label) return;

        // Clean old inline input mode (if previously injected).
        label.querySelector('.ql-picker-inline-input')?.remove();

        let searchContainer = optionsContainer.querySelector('.ql-picker-search-container') as HTMLDivElement | null;
        let searchInput = optionsContainer.querySelector('.ql-picker-search-input') as HTMLInputElement | null;

        if (!searchContainer) {
            searchContainer = document.createElement('div');
            searchContainer.className = 'ql-picker-search-container';
            optionsContainer.insertBefore(searchContainer, optionsContainer.firstChild);
        }

        if (!searchInput) {
            searchInput = document.createElement('input');
            searchInput.type = 'text';
            searchInput.className = 'ql-picker-search-input';
            searchInput.placeholder = isFontPicker ? 'Tim phong chu...' : 'Tim co chu...';
            searchContainer.appendChild(searchInput);
        }

        if (pickerEl.dataset.searchInit === '1') return;

        const filterItems = (term: string) => {
            const keyword = term.trim().toLowerCase();
            const items = optionsContainer.querySelectorAll('.ql-picker-item');
            items.forEach((item) => {
                const itemEl = item as HTMLElement;
                const text = (
                    item.getAttribute('data-label') ||
                    item.textContent ||
                    item.getAttribute('data-value') ||
                    ''
                ).toLowerCase();
                itemEl.style.display = !keyword || text.includes(keyword) ? '' : 'none';
            });
        };

        const resetItems = () => {
            const items = optionsContainer.querySelectorAll('.ql-picker-item');
            items.forEach((item) => {
                (item as HTMLElement).style.display = '';
            });
        };

        searchInput.addEventListener('click', (e) => {
            e.stopPropagation();
        });

        searchInput.addEventListener('input', () => {
            filterItems(searchInput!.value);
        });

        searchInput.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
                searchInput!.value = '';
                resetItems();
                pickerEl.classList.remove('ql-expanded');
                searchInput!.blur();
            }
        });

        label.addEventListener('click', () => {
            window.setTimeout(() => {
                if (pickerEl.classList.contains('ql-expanded')) {
                    searchInput!.focus();
                }
            }, 0);
        });

        optionsContainer.addEventListener('click', () => {
            searchInput!.value = '';
            resetItems();
        });

        pickerEl.addEventListener('mouseleave', () => {
            if (!pickerEl.classList.contains('ql-expanded')) {
                searchInput!.value = '';
                resetItems();
            }
        });

        pickerEl.dataset.searchInit = '1';
    });
};

export const setupTableKeyboardHandlers = (quill: any) => {
    if (!quill || !quill.root) return;

    quill.root.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
            const nativeSel = window.getSelection();
            if (!nativeSel || nativeSel.rangeCount === 0) return;
            const range = nativeSel.getRangeAt(0);
            
            const host = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
                ? (range.commonAncestorContainer as Element)
                : range.commonAncestorContainer.parentElement;
                
            const cell = host?.closest('td, th') as HTMLElement | null;
            if (cell && quill.root.contains(cell)) {
                // Prevent Quill from creating a new paragraph outside the table
                e.preventDefault();
                e.stopPropagation();

                // Delete selected content if any
                if (!range.collapsed) {
                    range.deleteContents();
                }

                // Insert <br> at cursor position
                const br = document.createElement('br');
                range.insertNode(br);
                
                // Move cursor after the inserted <br>
                range.setStartAfter(br);
                range.collapse(true);
                nativeSel.removeAllRanges();
                nativeSel.addRange(range);
                
                // Scroll cell into view if needed
                cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }
        } else if (e.key === 'Tab') {
            const nativeSel = window.getSelection();
            if (!nativeSel || nativeSel.rangeCount === 0) return;
            const range = nativeSel.getRangeAt(0);
            
            const host = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
                ? (range.commonAncestorContainer as Element)
                : range.commonAncestorContainer.parentElement;
                
            const cell = host?.closest('td, th') as HTMLElement | null;
            if (cell && quill.root.contains(cell)) {
                e.preventDefault();
                e.stopPropagation();
                
                const table = cell.closest('table');
                if (!table) return;
                
                const cells = Array.from(table.querySelectorAll('td, th'));
                const currentIndex = cells.indexOf(cell);
                let nextIndex = currentIndex + (e.shiftKey ? -1 : 1);
                
                if (nextIndex >= 0 && nextIndex < cells.length) {
                    const nextCell = cells[nextIndex] as HTMLElement;
                    // Place cursor at the end of next cell
                    const newRange = document.createRange();
                    newRange.selectNodeContents(nextCell);
                    newRange.collapse(false); // false = end
                    nativeSel.removeAllRanges();
                    nativeSel.addRange(newRange);
                    nextCell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                }
            }
        } else if ((e.key === 'Backspace' || e.key === 'Delete') && (e.ctrlKey || e.shiftKey)) {
            // Shortcut: Ctrl+Backspace or Shift+Delete to remove current table
            const cell = getCurrentTableCellElement(quill);
            if (cell) {
                const table = cell.closest('table');
                if (table) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (window.confirm('Bạn có chắc chắn muốn xóa toàn bộ bảng này không?')) {
                        table.remove();
                        quill.update('user');
                    }
                }
            }
        }
    }, true); 
};

/**
 * Monitors the editor content and dynamically applies `margin-top` to elements that 
 * cross the physical A4 page boundary, pushing them past the visual margin.
 */
export function setupAutoPagination(quill: any) {
    if (!quill || !quill.root) return () => {};

    // Ensure container layout allows accurate offsetTop reads
    quill.root.style.position = 'relative';

    // Dynamic Calibration: Measure exactly how many pixels represent 1mm and 297mm in the current browser zoom/DPI
    const calibrate = () => {
        const dummy = document.createElement('div');
        dummy.style.cssText = 'height: 297mm; width: 20mm; position: absolute; top: -9999px; visibility: hidden;';
        document.body.appendChild(dummy);
        const pageHPx = dummy.getBoundingClientRect().height;
        const marginPx = dummy.getBoundingClientRect().width; // We used width: 20mm for measurement
        document.body.removeChild(dummy);
        return {
            PAGE_H: pageHPx,
            MARGIN_T: marginPx,
            MARGIN_B: marginPx,
        };
    };

    let { PAGE_H, MARGIN_T, MARGIN_B } = calibrate();
    
    // Recalibrate on window resize (which happens on zoom)
    window.addEventListener('resize', () => {
        const calibrated = calibrate();
        PAGE_H = calibrated.PAGE_H;
        MARGIN_T = calibrated.MARGIN_T;
        MARGIN_B = calibrated.MARGIN_B;
    });

    const styleId = `quill-pagination-style`;
    
    let styleEl = document.getElementById(styleId);
    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
    }

    const applyPagination = () => {
        const root = quill.root;
        const children = Array.from(root.children) as HTMLElement[];
        
        // Pass 1: Temporarily remove pagination CSS to measure the document's natural text flow
        styleEl!.innerHTML = '';

        // Pass 2: Force a synchronous layout calculation
        // Temporarily disable transitions to get clean measurements
        const originalTransition = root.style.transition;
        root.style.transition = 'none';
        
        // Force reflow
        // eslint-disable-next-line @typescript-eslint/no-unused-expressions
        root.offsetHeight; 
        
        const rootRect = root.getBoundingClientRect();
        
        // Pass 3: Calculate margins iteratively and build raw CSS string
        let accumulatedPush = 0;
        let finalCss = '';

        for (let i = 0; i < children.length; i++) {
            const child = children[i];
            const childRect = child.getBoundingClientRect();
            
            // Measure relative to root top (this includes parent padding)
            const naturalRelativeY = childRect.top - rootRect.top;
            const virtualY = naturalRelativeY + accumulatedPush;
            const childH = childRect.height;
            
            const currentPage = Math.floor(virtualY / PAGE_H);
            const contentEnd = (currentPage + 1) * PAGE_H - MARGIN_B;
            const nextPageContentStart = (currentPage + 1) * PAGE_H + MARGIN_T;

            if (virtualY + childH > contentEnd) {
                // Determine if we should push this element to the next page
                if (virtualY > (currentPage * PAGE_H + MARGIN_T + 4)) {
                    const extraPush = nextPageContentStart - virtualY;
                    finalCss += `\n.word-mode .ql-editor > :nth-child(${i + 1}) { margin-top: ${extraPush}px !important; }`;
                    accumulatedPush += extraPush;
                }
            }
        }
        
        // Inject the CSS
        styleEl!.innerHTML = `@media screen { ${finalCss} }`;
        
        // Restore transition
        requestAnimationFrame(() => {
            root.style.transition = originalTransition;
        });

        // Ensure cursor is visible if it was pushed or if we just entered a new page
        const selection = quill.getSelection();
        if (selection) {
            setTimeout(() => {
                const bounds = quill.getBounds(selection.index);
                if (bounds) {
                    const cursorRelTop = bounds.top; // Relative to editor top
                    
                    // If cursor is near bottom of editor viewport or if we just jumped
                    const container = root;
                    const viewportBottom = container.scrollTop + container.clientHeight;
                    
                    if (cursorRelTop + 40 > viewportBottom || cursorRelTop < container.scrollTop) {
                        container.scrollTo({
                            top: cursorRelTop - 100, // Keep some context above
                            behavior: 'smooth'
                        });
                    }
                }
            }, 50);
        }
    };

    quill.on('text-change', (delta: any) => {
        applyPagination();
        
        // Special case: if Enter was pressed (newline added)
        const isNewline = delta.ops.some((op: any) => op.insert && op.insert.includes('\n'));
        if (isNewline) {
            setTimeout(applyPagination, 10);
        }
    });

    quill.on('selection-change', (range: any) => {
        if (range) {
            // Ensure focus follows when clicking into different pages
            setTimeout(() => {
                const bounds = quill.getBounds(range.index);
                if (bounds) {
                    const container = quill.root;
                    // Check if cursor is outside current visible viewport of the editor
                    const isBelow = bounds.top + 20 > (container.scrollTop + container.clientHeight);
                    const isAbove = bounds.top < container.scrollTop;
                    if (isBelow || isAbove) {
                        container.scrollTo({ top: bounds.top - 150, behavior: 'smooth' });
                    }
                }
            }, 100);
        }
    });

    // Run initially for loaded documents
    setTimeout(applyPagination, 100);

    return () => {
        if (styleEl && styleEl.parentNode) {
            styleEl.parentNode.removeChild(styleEl);
        }
    };
}
