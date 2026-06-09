import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Empty, Space, Spin } from 'antd';
import {
    TeamOutlined,
    ZoomInOutlined,
    ZoomOutOutlined,
    CompressOutlined,
    FullscreenOutlined,
    FullscreenExitOutlined,
} from '@ant-design/icons';
import departmentService, { BravoDeptTreeNode } from '../../../services/departmentService';
import userService from '../../../services/userService';
import type { BackendUser } from '../../../services/userService';
import { useMediaQuery } from '@/hooks/useMediaQuery';

const COLORS = {
    teal: '#0b6b63',
    cream: '#fbf2d6',
    line: '#475569',
    ink: '#0f172a',
};

type MiniNodeTone = 'teal' | 'white';

const MiniNode = ({
    tone,
    tag,
    title,
    subtitle,
    count,
    width = 260,
}: {
    tone: MiniNodeTone;
    tag?: string;
    title: string;
    subtitle?: string;
    count?: number;
    width?: number;
}) => {
    const isTeal = tone === 'teal';
    const bg = isTeal ? COLORS.teal : '#ffffff';
    const border = isTeal ? 'rgba(255,255,255,0.35)' : '#e5e7eb';
    const text = isTeal ? '#ffffff' : COLORS.ink;

    return (
        <div
            style={{
                width,
                borderRadius: 14,
                border: `2px solid ${border}`,
                background: bg,
                padding: '12px 14px',
                textAlign: 'center',
                boxShadow: isTeal
                    ? '0 10px 22px rgba(15,23,42,.18)'
                    : '0 10px 22px rgba(15,23,42,.10)',
            }}
        >
            {tag ? (
                <div
                    style={{
                        display: 'inline-block',
                        color: text,
                        fontSize: 11,
                        fontWeight: 900,
                        letterSpacing: 0.6,
                    }}
                >
                    {tag}
                </div>
            ) : null}
            <div
                style={{
                    marginTop: tag ? 8 : 0,
                    fontSize: 15,
                    fontWeight: 900,
                    color: text,
                    lineHeight: 1.2,
                }}
            >
                {title}
            </div>
            {subtitle ? (
                <div
                    style={{
                        marginTop: 6,
                        fontSize: 12,
                        color: isTeal ? 'rgba(255,255,255,0.9)' : '#6b7280',
                    }}
                >
                    {subtitle}
                </div>
            ) : null}
            {typeof count === 'number' ? (
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'center' }}>
                    <span
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            background: '#ffffff',
                            color: COLORS.ink,
                            borderRadius: 999,
                            padding: '3px 10px',
                            fontSize: 12,
                            fontWeight: 800,
                        }}
                    >
                        <TeamOutlined /> {count} NV
                    </span>
                </div>
            ) : null}
        </div>
    );
};

const ArrowLayer = ({
    lines,
    width,
    height,
}: {
    lines: { x1: number; y1: number; x2: number; y2: number }[];
    width: number;
    height: number;
}) => (
    <svg width={width} height={height} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        <defs>
            <marker id="bravoOrgArrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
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
                markerEnd="url(#bravoOrgArrow)"
                strokeLinecap="round"
            />
        ))}
    </svg>
);

interface LayoutNode {
    node: BravoDeptTreeNode;
    children: LayoutNode[];
    depth: number;
    x: number;
    y: number;
    cx: number;
    width: number;
    height: number;
    nodeW: number;
    nodeH: number;
}

function buildLayoutNode(node: BravoDeptTreeNode, depth: number): LayoutNode {
    return {
        node,
        depth,
        children: (node.children ?? []).map((child) => buildLayoutNode(child, depth + 1)),
        x: 0,
        y: 0,
        cx: 0,
        width: 0,
        height: 0,
        nodeW: 0,
        nodeH: 0,
    };
}

function nodeTone(depth: number, hasChildren: boolean): MiniNodeTone {
    if (depth === 0 || (depth === 1 && hasChildren)) return 'teal';
    return 'white';
}

function nodeTag(depth: number, hasChildren: boolean): string {
    if (depth === 0) return 'TỔ CHỨC';
    if (hasChildren) return depth === 1 ? 'KHỐI / BAN' : 'PHÒNG BAN';
    return 'PHÒNG BAN';
}

const DepartmentBravoOrgPage: React.FC = () => {
    const isCompact = useMediaQuery('(max-width: 1024px)');
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const contentRef = useRef<HTMLDivElement | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [dragging, setDragging] = useState(false);
    const dragStart = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [loading, setLoading] = useState(true);
    const [tree, setTree] = useState<BravoDeptTreeNode[]>([]);
    const [users, setUsers] = useState<BackendUser[]>([]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        Promise.all([
            departmentService.getBravoTree(),
            userService.getUsers({ page: 1, limit: 2000 }),
        ])
            .then(([treeRes, userRes]) => {
                if (cancelled) return;
                setTree(treeRes.data ?? []);
                setUsers(userRes.data ?? []);
            })
            .catch(() => {
                if (!cancelled) {
                    setTree([]);
                    setUsers([]);
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
    }, []);

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            containerRef.current?.requestFullscreen().catch(console.error);
        } else {
            document.exitFullscreen().catch(console.error);
        }
    };

    const { totalCountByDeptId, totalEmployees } = useMemo(() => {
        const direct = new Map<number, number>();
        let activeTotal = 0;

        for (const user of users) {
            if (user.status !== 'active') continue;
            activeTotal++;

            const ids = Array.isArray(user.bravoDepartmentIds)
                ? user.bravoDepartmentIds
                : user.Department?.id
                  ? [user.Department.id]
                  : [];

            for (const id of ids) {
                const deptId = Number(id);
                if (deptId > 0) {
                    direct.set(deptId, (direct.get(deptId) ?? 0) + 1);
                }
            }
        }

        const total = new Map<number, number>();
        const walk = (node: BravoDeptTreeNode): number => {
            let sum = direct.get(node.id) ?? 0;
            for (const child of node.children ?? []) {
                sum += walk(child);
            }
            total.set(node.id, sum);
            return sum;
        };
        tree.forEach(walk);

        return { totalCountByDeptId: total, totalEmployees: activeTotal };
    }, [tree, users]);

    const chart = useMemo(() => {
        if (!tree.length) return null;

        const GAP_X = isCompact ? 36 : 60;
        const GAP_Y = isCompact ? 36 : 60;
        const rootNodes = tree.map((node) => buildLayoutNode(node, 0));

        const calcSize = (node: LayoutNode) => {
            node.children.forEach(calcSize);
            node.nodeW = isCompact ? 220 : 250;
            node.nodeH = 108;

            if (node.children.length === 0) {
                node.width = node.nodeW;
                node.height = node.nodeH;
                return;
            }

            let w = 0;
            let maxChildH = 0;
            node.children.forEach((child, i) => {
                w += child.width;
                if (i < node.children.length - 1) w += GAP_X;
                if (child.height > maxChildH) maxChildH = child.height;
            });
            node.width = Math.max(node.nodeW, w);
            node.height = node.nodeH + GAP_Y + maxChildH;
        };
        rootNodes.forEach(calcSize);

        const assignPositions = (node: LayoutNode, cx: number, ty: number) => {
            node.cx = cx;
            node.x = cx - node.nodeW / 2;
            node.y = ty;

            if (node.children.length === 0) return;

            const childrenTotalW =
                node.children.reduce((sum, c) => sum + c.width, 0) +
                (node.children.length - 1) * GAP_X;
            let startX = cx - childrenTotalW / 2;
            const childY = ty + node.nodeH + GAP_Y;

            node.children.forEach((child) => {
                assignPositions(child, startX + child.width / 2, childY);
                startX += child.width + GAP_X;
            });
        };

        let currentCx = 60;
        rootNodes.forEach((root) => {
            assignPositions(root, currentCx + root.width / 2, 40);
            currentCx += root.width + GAP_X;
        });

        const allLines: { x1: number; y1: number; x2: number; y2: number }[] = [];
        const flatNodes: LayoutNode[] = [];
        let maxW = 0;
        let maxH = 0;

        const collect = (node: LayoutNode) => {
            flatNodes.push(node);
            if (node.cx + node.width / 2 > maxW) maxW = node.cx + node.width / 2;
            if (node.y + node.nodeH > maxH) maxH = node.y + node.nodeH;

            if (node.children.length > 0) {
                const myBottomY = node.y + node.nodeH;
                const minChildY = Math.min(...node.children.map((c) => c.y));
                const midY = myBottomY + (minChildY - myBottomY) / 2;

                allLines.push({ x1: node.cx, y1: myBottomY, x2: node.cx, y2: midY });

                const minX = node.children[0].cx;
                const maxX = node.children[node.children.length - 1].cx;
                if (node.children.length > 1) {
                    allLines.push({ x1: minX, y1: midY, x2: maxX, y2: midY });
                }

                node.children.forEach((child) => {
                    allLines.push({ x1: child.cx, y1: midY, x2: child.cx, y2: child.y });
                    collect(child);
                });
            }
        };
        rootNodes.forEach(collect);

        const canvasW = Math.max(maxW + 200, 800);
        const canvasH = Math.max(maxH + 200, 600);

        return { allLines, flatNodes, canvasW, canvasH };
    }, [tree, isCompact]);

    const clampScale = (v: number) => Math.max(0.3, Math.min(2.5, v));

    const fitToView = () => {
        const viewport = viewportRef.current;
        const content = contentRef.current;
        if (!viewport || !content) return;
        const vp = viewport.getBoundingClientRect();
        const naturalW = content.scrollWidth || content.offsetWidth;
        const naturalH = content.scrollHeight || content.offsetHeight;
        const pad = isCompact ? 24 : 48;
        const sx = (vp.width - pad * 2) / Math.max(1, naturalW);
        const sy = (vp.height - pad * 2) / Math.max(1, naturalH);
        setScale(clampScale(Math.min(1, sx, sy)));
        setOffset({ x: 0, y: 0 });
    };

    useLayoutEffect(() => {
        if (!chart) return;
        const t = window.setTimeout(() => fitToView(), 50);
        return () => window.clearTimeout(t);
    }, [chart, isCompact]);

    if (loading) {
        return (
            <div style={{ padding: '80px 0', textAlign: 'center' }}>
                <Spin size="large" />
            </div>
        );
    }

    if (!tree.length) {
        return <Empty description="Chưa có dữ liệu phòng ban từ Bravo" style={{ padding: '60px 0' }} />;
    }

    if (!chart) {
        return <Empty description="Không thể dựng sơ đồ tổ chức" style={{ padding: '60px 0' }} />;
    }

    return (
        <div
            ref={containerRef}
            style={{
                position: 'relative',
                width: '100%',
                height: isFullscreen ? '100vh' : isCompact ? 'calc(100dvh - 260px)' : 'calc(100vh - 200px)',
                minHeight: isCompact ? 420 : 520,
                overflow: 'hidden',
                background: COLORS.cream,
                borderRadius: isFullscreen ? 0 : 12,
                border: isFullscreen ? 'none' : '1px solid #e5e7eb',
            }}
        >
            <div
                style={{
                    position: 'absolute',
                    top: isCompact ? 8 : 16,
                    left: isCompact ? 8 : 16,
                    zIndex: 10,
                    background: 'white',
                    padding: 4,
                    borderRadius: 8,
                    boxShadow: '0 4px 6px rgba(0,0,0,0.05)',
                }}
            >
                <Space size={isCompact ? 2 : 4} wrap={isCompact}>
                    <Button size={isCompact ? 'small' : 'middle'} type="text" icon={<ZoomOutOutlined />} onClick={() => setScale((s) => clampScale(Number((s / 1.15).toFixed(3))))} />
                    <Button size={isCompact ? 'small' : 'middle'} type="text" icon={<ZoomInOutlined />} onClick={() => setScale((s) => clampScale(Number((s * 1.15).toFixed(3))))} />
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
                }}
            >
                <TeamOutlined style={{ marginRight: 6, color: '#2563eb' }} />
                Tổng số nhân viên: {totalEmployees}
            </div>

            <div
                ref={viewportRef}
                style={{
                    position: 'absolute',
                    inset: 0,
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
                    setOffset({
                        x: dragStart.current.ox + (e.clientX - dragStart.current.x),
                        y: dragStart.current.oy + (e.clientY - dragStart.current.y),
                    });
                }}
                onPointerUp={(e) => {
                    setDragging(false);
                    dragStart.current = null;
                    e.currentTarget.releasePointerCapture(e.pointerId);
                }}
                onPointerCancel={() => {
                    setDragging(false);
                    dragStart.current = null;
                }}
                onWheel={(e) => {
                    e.preventDefault();
                    const zoomFactor = e.deltaY < 0 ? 1.08 : 1 / 1.08;
                    setScale((s) => clampScale(s * zoomFactor));
                }}
            >
                <div
                    ref={contentRef}
                    style={{
                        position: 'absolute',
                        left: '50%',
                        top: 30,
                        transform: `translate(calc(-50% + ${offset.x}px), ${offset.y}px) scale(${scale})`,
                        transformOrigin: 'top center',
                        transition: dragging ? 'none' : 'transform 0.1s ease-out',
                        willChange: 'transform',
                        display: 'inline-block',
                    }}
                >
                    <div
                        style={{
                            position: 'relative',
                            width: chart.canvasW,
                            height: chart.canvasH,
                            background: COLORS.cream,
                            borderRadius: 18,
                            overflow: 'hidden',
                        }}
                    >
                        <div
                            style={{
                                position: 'absolute',
                                inset: 0,
                                backgroundImage: 'radial-gradient(rgba(107,122,144,0.12) 1px, transparent 1px)',
                                backgroundSize: '26px 26px',
                                opacity: 0.25,
                            }}
                        />
                        <ArrowLayer width={chart.canvasW} height={chart.canvasH} lines={chart.allLines} />
                        {chart.flatNodes.map((n) => {
                            const hasChildren = n.children.length > 0;
                            return (
                                <div
                                    key={`dept-${n.node.id}`}
                                    style={{ position: 'absolute', left: n.x, top: n.y }}
                                >
                                    <MiniNode
                                        tone={nodeTone(n.depth, hasChildren)}
                                        tag={nodeTag(n.depth, hasChildren)}
                                        title={n.node.name}
                                        subtitle={n.node.code ? `Mã: ${n.node.code}` : undefined}
                                        count={totalCountByDeptId.get(n.node.id) ?? 0}
                                        width={n.nodeW}
                                    />
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default DepartmentBravoOrgPage;
