import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Space, Empty } from 'antd';
import { TeamOutlined, ZoomInOutlined, ZoomOutOutlined, CompressOutlined, FullscreenOutlined, FullscreenExitOutlined } from '@ant-design/icons';
import type { Department } from '../../../services/departmentService';
import departmentGroupService from '../../../services/departmentGroupService';
import type { DepartmentGroup } from '../../../services/departmentGroupService';
import { useMediaQuery } from '@/hooks/useMediaQuery';

interface Props {
    depts: Department[];
    loading?: boolean;
    users?: { value: number; label: string; }[];
    blockEmployeeCounts?: Record<number, number>;
    totalEmployees?: number;
}

const DepartmentOrgPage: React.FC<Props> = ({ depts, blockEmployeeCounts, totalEmployees }) => {
    const isCompact = useMediaQuery('(max-width: 1024px)');
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const contentRef = useRef<HTMLDivElement | null>(null);
    const [scale, setScale] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [dragging, setDragging] = useState(false);
    const dragStart = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
    const [groups, setGroups] = useState<DepartmentGroup[]>([]);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        departmentGroupService.getGroups().then(setGroups).catch(() => {});
    }, []);

    useEffect(() => {
        const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
    }, []);

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            containerRef.current?.requestFullscreen().catch(err => console.error(err));
        } else {
            document.exitFullscreen().catch(err => console.error(err));
        }
    };


    const chartRoot = useMemo(() => {
        // Prefer the seeded org-chart root (HĐQT). Fallback to the first root by sortOrder.
        const hdqt = depts.find(d => d.code === 'DEPT_HDQT');
        if (hdqt) return hdqt;
        const roots = depts.filter((d) => !d.parentId).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        return roots[0] ?? null;
    }, [depts]);

    // Ensure chart renders one tree per branch (API is usually branch-scoped, but keep this safe).




    const COLORS = {
        teal: '#0b6b63',
        teal2: '#0a5d56',
        orange: '#d9792b',
        mustard: '#b38b17',
        cream: '#fbf2d6',
        cream2: '#f8edd0',
        purple: '#5a3dbb',
        line: '#475569', // Slightly darker/richer slate
        ink: '#0f172a',
    };

    type MiniNodeTone = 'teal' | 'orange' | 'mustard' | 'purple' | 'white';

    const MiniNode = ({
        tone,
        tag,
        title,
        subtitle,
        count,
        width = 260,
        employees,
    }: {
        tone: MiniNodeTone;
        tag?: string;
        title: string;
        subtitle?: string;
        count?: number;
        width?: number;
        employees?: { id: number; fullName?: string }[];
    }) => {
        const isTeal = tone === 'teal';
        const isMustard = tone === 'mustard';
        const isPurple = tone === 'purple';
        const bg =
            isTeal ? COLORS.teal :
            isMustard ? COLORS.mustard :
            isPurple ? COLORS.purple :
            '#ffffff';
        const border = isTeal ? 'rgba(255,255,255,0.35)' : '#e5e7eb';
        const text = (isTeal || isMustard || isPurple) ? '#ffffff' : COLORS.ink;
        const tagBg = tone === 'orange' ? COLORS.orange : (!isTeal && !isMustard && !isPurple ? COLORS.orange : null);
        return (
            <div
                style={{
                    width,
                    borderRadius: 14,
                    border: `2px solid ${border}`,
                    background: bg,
                    padding: '12px 14px',
                    textAlign: 'center',
                    boxShadow: (isTeal || isMustard || isPurple)
                        ? '0 10px 22px rgba(15,23,42,.18)'
                        : '0 10px 22px rgba(15,23,42,.10)',
                }}
            >
                {tag ? (
                    <div style={{ display: 'inline-block', background: tagBg ?? 'transparent', color: (tagBg ? '#fff' : text), borderRadius: 999, padding: tagBg ? '3px 10px' : 0, fontSize: 11, fontWeight: 900, letterSpacing: 0.6 }}>
                        {tag}
                    </div>
                ) : null}
                <div style={{ marginTop: tag ? 8 : 0, fontSize: 15, fontWeight: 900, color: text, lineHeight: 1.2 }}>
                    {title}
                </div>
                {subtitle ? (
                    <div style={{ marginTop: 6, fontSize: 12, color: (isTeal || isMustard || isPurple) ? 'rgba(255,255,255,0.9)' : '#6b7280' }}>
                        {subtitle}
                    </div>
                ) : null}
                {typeof count === 'number' ? (
                    <div style={{ marginTop: 8, display: 'flex', justifyContent: 'center' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#ffffff', color: COLORS.ink, borderRadius: 999, padding: '3px 10px', fontSize: 12, fontWeight: 800 }}>
                            <TeamOutlined /> {count} NV
                        </span>
                    </div>
                ) : null}
                {employees && employees.length > 0 ? (
                    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
                        {employees.map(emp => (
                            <div key={emp.id} style={{ fontSize: 13, color: (isTeal || isMustard || isPurple) ? 'rgba(255,255,255,0.95)' : COLORS.ink, fontWeight: 500 }}>
                                {emp.fullName}
                            </div>
                        ))}
                    </div>
                ) : null}
            </div>
        );
    };

    const ArrowLayer = ({ lines, width, height }: { lines: { x1: number; y1: number; x2: number; y2: number }[]; width: number; height: number }) => {
        return (
            <svg width={width} height={height} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                <defs>
                    <marker id="arrowHead" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
                        <path d="M0,0 L7,3 L0,6 Z" fill={COLORS.line} />
                    </marker>
                </defs>
                {lines.map((l, i) => (
                    <path
                        key={i}
                        d={`M ${l.x1} ${l.y1} L ${l.x2} ${l.y2}`}
                        stroke={COLORS.line}
                        strokeWidth={1.5}
                        fill="none"
                        markerEnd="url(#arrowHead)"
                        strokeLinecap="round"
                    />
                ))}
            </svg>
        );
    };


    const renderDynamicChart = () => {
        if (!depts || depts.length === 0) return <Empty description="Không có phòng ban" />;

        const displayGroupName = (name: string) => String(name || '').replace(/\s*\(\s*\d+\s*\)\s*$/g, '').trim();
        const groupEmployees = (g?: DepartmentGroup) => (g?.Members ?? []).map((m: any) => m.User);
        const groupTitle = (fallback: string, g?: DepartmentGroup) => {
            const base = displayGroupName(g?.name ?? fallback);
            const count = groupEmployees(g).length;
            return count > 0 ? `${base} (${count})` : base;
        };
        const getMiniH = (g?: DepartmentGroup) => {
            let h = 90;
            const emps = groupEmployees(g);
            if (emps.length > 0) h += emps.length * 19 + 14;
            return h;
        };
        const groupTone = (g?: DepartmentGroup): any => (g?.tone === 'teal' || g?.tone === 'mustard' || g?.tone === 'purple' ? g.tone : 'mustard');

        const countTotalUsersDeep = (deptId: number): number => {
            if (blockEmployeeCounts && typeof blockEmployeeCounts[deptId] === 'number') {
                return blockEmployeeCounts[deptId];
            }
            return 0;
        };

        // 1. Build tree structures
        const rootDepts = depts.filter(d => !d.parentId).sort((a,b)=>(a.sortOrder??0)-(b.sortOrder??0));
        const childrenMap = new Map<number, Department[]>();
        depts.forEach(d => {
            if (d.parentId) {
                if (!childrenMap.has(d.parentId)) childrenMap.set(d.parentId, []);
                childrenMap.get(d.parentId)!.push(d);
            }
        });
        const groupMap = new Map<number, DepartmentGroup[]>();
        (groups || []).forEach(g => {
            if (!groupMap.has(g.departmentId)) groupMap.set(g.departmentId, []);
            groupMap.get(g.departmentId)!.push(g);
        });

        childrenMap.forEach(arr => arr.sort((a,b)=>(a.sortOrder??0)-(b.sortOrder??0)));
        groupMap.forEach(arr => arr.sort((a,b)=>(a.sortOrder??0)-(b.sortOrder??0)));

        interface LayoutNode {
            dept: Department;
            children: LayoutNode[];
            groups: DepartmentGroup[];
            x: number;
            y: number;
            cx: number;
            width: number;
            height: number;
            nodeW: number;
            nodeH: number;
        }

        const buildLayoutNode = (dept: Department): LayoutNode => ({
            dept,
            children: (childrenMap.get(dept.id) || []).map(buildLayoutNode),
            groups: groupMap.get(dept.id) || [],
            x: 0, y: 0, cx: 0, width: 0, height: 0, nodeW: 0, nodeH: 0
        });

        // Use the explicit chartRoot (usually HĐQT) if available, otherwise just use the first root
        const rootNodes = chartRoot ? [buildLayoutNode(chartRoot)] : rootDepts.map(buildLayoutNode);

        const GAP_X = isCompact ? 36 : 60;
        const GAP_Y = isCompact ? 36 : 60;

        // 2. Bottom-up: calculate sizes
        const calcSize = (node: LayoutNode) => {
            node.children.forEach(calcSize);
            
            const isBoard = node.dept.type === 'board';
            const isBlock = node.dept.type === 'block';
            node.nodeW = (isBoard || isBlock) ? (isCompact ? 240 : 280) : (isCompact ? 220 : 250);
            node.nodeH = 108; // Estimated base box height
            
            let gH = 0;
            node.groups.forEach((g, i) => {
                gH += getMiniH(g);
                if (i < node.groups.length - 1) gH += 30; // 30px gap
            });
            const myStackH = node.nodeH + (gH > 0 ? 30 + gH : 0);
            
            // To prevent overlap of side-branching groups
            const minFootprint = node.groups.length > 0 ? (isCompact ? 420 : 500) : node.nodeW;

            if (node.children.length === 0) {
                node.width = minFootprint;
                node.height = myStackH;
            } else {
                let w = 0;
                let maxChildH = 0;
                node.children.forEach((c, i) => {
                    w += c.width;
                    if (i < node.children.length - 1) w += GAP_X;
                    if (c.height > maxChildH) maxChildH = c.height;
                });
                node.width = Math.max(minFootprint, w);
                node.height = myStackH + GAP_Y + maxChildH;
            }
        };

        rootNodes.forEach(calcSize);

        // 3. Top-down: assign absolute X and Y
        const assignPositions = (node: LayoutNode, cx: number, ty: number) => {
            node.cx = cx;
            node.x = cx - node.nodeW / 2;
            node.y = ty;

            let childrenTotalW = node.children.reduce((sum, c) => sum + c.width, 0) + (node.children.length > 0 ? (node.children.length - 1) * GAP_X : 0);
            
            // SPECIAL CASE: For TGD, we want the middle child (KT-TC) to be exactly under it.
            let startX = cx - (childrenTotalW / 2);
            if (node.dept.code === 'DEPT_TGD' && node.children.length >= 2) {
                // Căn đúng khối KT-TC (TGĐ là trưởng khối) thẳng dưới TGD — không dùng floor(n/2)
                // vì với 4 con (PTGD + KT-TC + PTGD + PTGD) chỉ số giữa là cột thứ 3, lệch KT-TC.
                const ktIdx = node.children.findIndex((c) => c.dept.code === 'DEPT_KT_TC');
                const midIdx = ktIdx >= 0 ? ktIdx : Math.floor(node.children.length / 2);
                const midChild = node.children[midIdx];
                
                // We want: startX + Sum(widths of prev children + gaps) + midChild.width/2 = node.cx
                let prevWidths = 0;
                for(let i=0; i<midIdx; i++) prevWidths += node.children[i].width + GAP_X;
                startX = node.cx - prevWidths - (midChild.width / 2);
            }

            let myStackH = node.nodeH;
            let gH = 0;
            node.groups.forEach((g, i) => {
                gH += getMiniH(g);
                if (i < node.groups.length - 1) gH += 30;
            });
            if (gH > 0) myStackH += 30 + gH;

            const childY = ty + myStackH + GAP_Y;

            node.children.forEach(c => {
                let childCx = startX + (c.width / 2);
                assignPositions(c, childCx, childY);
                startX += c.width + GAP_X;
            });
        };

        let currentCx = 60; // Left padding
        rootNodes.forEach(rn => {
            let cx = currentCx + rn.width / 2;
            assignPositions(rn, cx, 40); // Top padding
            currentCx += rn.width + GAP_X;
        });

        // 3.5 Align Blocks Horizontally
        const allLayoutNodes: LayoutNode[] = [];
        const flatten = (n: LayoutNode) => { allLayoutNodes.push(n); n.children.forEach(flatten); };
        rootNodes.forEach(flatten);

        let maxBlockY = 0;
        allLayoutNodes.forEach(n => {
            if (n.dept.type === 'block' && n.y > maxBlockY) maxBlockY = n.y;
        });

        if (maxBlockY > 0) {
            const shiftDown = (n: LayoutNode, delta: number) => {
                n.y += delta;
                n.children.forEach(c => shiftDown(c, delta));
            };
            allLayoutNodes.forEach(n => {
                if (n.dept.type === 'block' && n.y < maxBlockY) {
                    shiftDown(n, maxBlockY - n.y);
                }
            });
        }

        // 4. Collect Render Data
        const allLines: {x1:number, y1:number, x2:number, y2:number}[] = [];
        const flatNodes: LayoutNode[] = [];
        const flatGroups: { g: DepartmentGroup, x: number, y: number, w: number }[] = [];

        let maxW = 0;
        let maxH = 0;

        const collectRenderData = (node: LayoutNode) => {
            flatNodes.push(node);
            
            if (node.cx + node.width / 2 > maxW) maxW = node.cx + node.width / 2;
            if (node.y + node.nodeH > maxH) maxH = node.y + node.nodeH;

            if (node.children.length > 0) {
                let myBottomY = node.y + node.nodeH;
                const minChildY = Math.min(...node.children.map(c => c.y));
                const midY = myBottomY + (minChildY - myBottomY) / 2; 

                // TRUNK: node.cx, myBottomY -> node.cx, midY
                allLines.push({ x1: node.cx, y1: myBottomY, x2: node.cx, y2: midY });

                let minX = node.children[0].cx;
                let maxX = node.children[node.children.length - 1].cx;

                // SPAN: minX, midY -> maxX, midY
                if (node.children.length > 1) {
                    allLines.push({ x1: minX, y1: midY, x2: maxX, y2: midY });
                }

                node.children.forEach(c => {
                    // BRANCH: c.cx, midY -> c.cx, c.y
                    allLines.push({ x1: c.cx, y1: midY, x2: c.cx, y2: c.y });
                    collectRenderData(c);
                });
            }

            // Sub-groups L-shaped spine
            if (node.groups.length > 0) {
                const spineX = node.cx;
                let curY = node.y + node.nodeH + 30; // 30px drop before first group
                
                allLines.push({x1: spineX, y1: node.y + node.nodeH, x2: spineX, y2: curY});
                
                node.groups.forEach((g, i) => {
                    const groupH = getMiniH(g);
                    const isLast = i === node.groups.length - 1;
                    const groupMidY = curY + 24; // Branch off around 24px into the group's bounding box
                    
                    // Horizontal right branch
                    allLines.push({x1: spineX, y1: groupMidY, x2: spineX + 24, y2: groupMidY});
                    
                    // Position group
                    flatGroups.push({ g, x: spineX + 24, y: curY, w: 230 });
                    
                    if (!isLast) {
                        const nextY = curY + groupH + 30;
                        // Spine continues down to next branch point
                        allLines.push({x1: spineX, y1: groupMidY, x2: spineX, y2: nextY + 24});
                        curY = nextY;
                    }
                    if (curY + groupH > maxH) maxH = curY + groupH;
                });
            }
        };

        rootNodes.forEach(collectRenderData);

        const canvasW = Math.max(maxW + 200, window.innerWidth);
        const canvasH = Math.max(maxH + 200, window.innerHeight);

        return (
            <div
                style={{
                    position: 'relative',
                    width: canvasW,
                    height: canvasH,
                    background: COLORS.cream,
                    borderRadius: 18,
                    overflow: 'hidden',
                }}
            >
                {/* subtle background */}
                <div style={{
                    position: 'absolute', inset: 0,
                    backgroundImage: 'radial-gradient(rgba(107,122,144,0.12) 1px, transparent 1px)',
                    backgroundSize: '26px 26px',
                    opacity: 0.25,
                }} />

                <ArrowLayer width={canvasW} height={canvasH} lines={allLines} />

                {flatNodes.map((n) => (
                    <div key={`dept-${n.dept.id}`} style={{ position: 'absolute', left: n.x, top: n.y }}>
                        <MiniNode
                            tone={(n.dept.type === 'board' || n.dept.type === 'block') ? 'teal' : 'white'}
                            tag={n.dept.type === 'board' ? 'BAN LÃNH ĐẠO' : n.dept.type === 'block' ? 'KHỐI' : 'PHÒNG BAN'}
                            title={n.dept.name}
                            subtitle={n.dept.code === 'DEPT_HDQT' ? undefined : `${n.dept.type === 'board' ? 'Đại diện' : n.dept.type === 'block' ? 'Trưởng khối' : 'Trưởng phòng'}: ${n.dept.Head?.fullName ?? 'Chưa phân công'}`}
                            count={n.dept.type === 'block' ? countTotalUsersDeep(n.dept.id) : undefined}
                            width={n.nodeW}
                        />
                    </div>
                ))}

                {flatGroups.map((fg) => (
                    <div key={`grp-${fg.g.id}`} style={{ position: 'absolute', left: fg.x, top: fg.y }}>
                        <MiniNode
                            tone={groupTone(fg.g)}
                            title={groupTitle(fg.g.name, fg.g)}
                            employees={groupEmployees(fg.g)}
                            width={fg.w}
                        />
                    </div>
                ))}
            </div>
        );
    };

    const clampScale = (v: number) => Math.max(0.3, Math.min(2.5, v));

    const fitToView = () => {
        const viewport = viewportRef.current;
        const content = contentRef.current;
        if (!viewport || !content) return;
        const vp = viewport.getBoundingClientRect();
        const ct = content.getBoundingClientRect();
        const naturalW = content.scrollWidth || ct.width;
        const naturalH = content.scrollHeight || ct.height;
        const pad = isCompact ? 24 : 48;
        const sx = (vp.width - pad * 2) / Math.max(1, naturalW);
        const sy = (vp.height - pad * 2) / Math.max(1, naturalH);
        const nextScale = clampScale(Math.min(1, sx, sy));
        setScale(nextScale);
        setOffset({ x: 0, y: 0 });
    };

    useLayoutEffect(() => {
        if (!depts.length) return;
        const t = window.setTimeout(() => fitToView(), 50);
        return () => window.clearTimeout(t);
    }, [depts.length, isCompact]);

    if (!depts.length) {
        return <Empty description="Chưa có dữ liệu phòng ban" style={{ padding: '60px 0' }} />;
    }
    if (!chartRoot) {
        return <Empty description="Chưa có dữ liệu sơ đồ công ty" style={{ padding: '60px 0' }} />;
    }

    return (
        <div
            ref={containerRef}
            style={{
                position: 'relative',
                width: '100%',
                height: isFullscreen ? '100vh' : (isCompact ? 'calc(100dvh - 260px)' : 'calc(100vh - 200px)'),
                minHeight: isCompact ? 420 : 520,
                overflow: 'hidden',
                background: COLORS.cream,
                borderRadius: isFullscreen ? 0 : 12,
                border: isFullscreen ? 'none' : '1px solid #e5e7eb',
            }}
        >
            <div style={{ position: 'absolute', top: isCompact ? 8 : 16, left: isCompact ? 8 : 16, zIndex: 10, background: 'white', padding: 4, borderRadius: 8, boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
                <Space size={isCompact ? 2 : 4} wrap={isCompact}>
                    <Button size={isCompact ? 'small' : 'middle'} type="text" icon={<ZoomOutOutlined />} onClick={() => setScale(s => clampScale(Number((s / 1.15).toFixed(3))))} />
                    <Button size={isCompact ? 'small' : 'middle'} type="text" icon={<ZoomInOutlined />} onClick={() => setScale(s => clampScale(Number((s * 1.15).toFixed(3))))} />
                    <Button size={isCompact ? 'small' : 'middle'} type="text" icon={<CompressOutlined />} onClick={fitToView} title="Vừa màn hình" />
                    <Button size={isCompact ? 'small' : 'middle'} type="text" icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />} onClick={toggleFullscreen} title="Toàn màn hình" />
                </Space>
            </div>
            <div
                style={{
                    position: 'absolute',
                    top: isCompact ? 8 : 16,
                    right: isCompact ? 8 : 16,
                    zIndex: 10,
                    background: '#ffffff',
                    border: '1px solid #dbeafe',
                    color: '#0f172a',
                    borderRadius: 999,
                    padding: isCompact ? '6px 10px' : '8px 14px',
                    fontSize: isCompact ? 12 : 13,
                    fontWeight: 700,
                    boxShadow: '0 4px 10px rgba(15,23,42,.06)',
                    maxWidth: isCompact ? 'calc(100% - 16px)' : undefined,
                }}
            >
                <TeamOutlined style={{ marginRight: 6, color: '#2563eb' }} />
                Tổng số nhân viên: {Number(totalEmployees ?? 0)}
            </div>
            
            <div
                ref={viewportRef}
                style={{
                    position: 'absolute', inset: 0,
                    cursor: dragging ? 'grabbing' : 'grab',
                    touchAction: 'none',
                    userSelect: 'none',
                }}
                onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    setDragging(true);
                    dragStart.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
                    e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                    if (!dragging || !dragStart.current) return;
                    const dx = e.clientX - dragStart.current.x;
                    const dy = e.clientY - dragStart.current.y;
                    setOffset({ x: dragStart.current.ox + dx, y: dragStart.current.oy + dy });
                }}
                onPointerUp={(e) => {
                    setDragging(false);
                    dragStart.current = null;
                    e.currentTarget.releasePointerCapture(e.pointerId);
                }}
                onPointerCancel={() => { setDragging(false); dragStart.current = null; }}
                onWheel={(e) => {
                    e.preventDefault();
                    const zoomFactor = e.deltaY < 0 ? 1.08 : 1 / 1.08;
                    setScale(s => clampScale(s * zoomFactor));
                }}
            >
                <div
                    ref={contentRef}
                    style={{
                        position: 'absolute',
                        left: '50%', top: 30, // Start higher since no title bar
                        transform: `translate(calc(-50% + ${offset.x}px), ${offset.y}px) scale(${scale})`,
                        transformOrigin: 'top center',
                        transition: dragging ? 'none' : 'transform 0.1s ease-out',
                        willChange: 'transform',
                        display: 'inline-block', // shrink to fit contents
                    }}
                >
                    {renderDynamicChart()}
                </div>
            </div>
        </div>
    );
};

export default DepartmentOrgPage;
