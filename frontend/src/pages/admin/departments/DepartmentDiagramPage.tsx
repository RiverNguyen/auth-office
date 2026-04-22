import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Col, Descriptions, Divider, Empty, Input, List, Row, Space, Spin, Tag, message } from 'antd';
import { ArrowLeftOutlined, TeamOutlined, UserOutlined, ZoomInOutlined, ZoomOutOutlined, ExpandOutlined, CompressOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import departmentService, { Department } from '@/services/departmentService';
import userService, { BackendUser } from '@/services/userService';
import { useMediaQuery } from '@/hooks/useMediaQuery';

type DeptUser = BackendUser & { deptId?: number };

function collectDescendantIds(depts: Department[], rootId: number): number[] {
    const childrenMap = new Map<number, number[]>();
    depts.forEach((d) => {
        if (d.parentId) {
            const arr = childrenMap.get(d.parentId) ?? [];
            arr.push(d.id);
            childrenMap.set(d.parentId, arr);
        }
    });
    const out: number[] = [];
    const stack = [rootId];
    while (stack.length) {
        const id = stack.pop()!;
        const kids = childrenMap.get(id) ?? [];
        out.push(...kids);
        stack.push(...kids);
    }
    return out;
}

const DepartmentDiagramPage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [depts, setDepts] = useState<Department[]>([]);
    const [users, setUsers] = useState<DeptUser[]>([]);
    const [selectedId, setSelectedId] = useState<number | null>(id ? Number(id) : null);
    const [search, setSearch] = useState('');
    const [employeeOpen, setEmployeeOpen] = useState(true);
    const [fullScreenOpen, setFullScreenOpen] = useState(false);

    const viewportRef = useRef<HTMLDivElement | null>(null);
    const contentRef = useRef<HTMLDivElement | null>(null);
    const [scale, setScale] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [dragging, setDragging] = useState(false);
    const dragStart = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
    const activePointerId = useRef<number | null>(null);

    useEffect(() => {
        const load = async () => {
            try {
                setLoading(true);
                const [deptList, userRes] = await Promise.all([
                    departmentService.getDepartments(),
                    userService.getUsers({ page: 1, limit: 500 }).catch(() => ({ data: [], metadata: { total: 0, page: 1, limit: 500, totalPages: 1 } })),
                ]);
                setDepts(deptList);
                setUsers(
                    (userRes.data || []).map((u) => ({
                        ...u,
                        deptId: u.Department?.id,
                    })),
                );
            } catch {
                message.error('Không thể tải dữ liệu sơ đồ phòng ban');
            } finally {
                setLoading(false);
            }
        };
        load();
    }, []);

    useEffect(() => {
        if (!id) return;
        setSelectedId(Number(id));
    }, [id]);

    const selectedDept = useMemo(
        () => (selectedId ? depts.find((d) => d.id === selectedId) ?? null : null),
        [depts, selectedId],
    );

    const childrenOf = useMemo(() => {
        const map = new Map<number, Department[]>();
        depts.forEach((d) => {
            if (!d.parentId) return;
            const arr = map.get(d.parentId) ?? [];
            arr.push(d);
            map.set(d.parentId, arr);
        });
        // stable order by sortOrder then name
        for (const [k, arr] of map.entries()) {
            arr.sort((a, b) => {
                const sa = a.sortOrder ?? 0;
                const sb = b.sortOrder ?? 0;
                if (sa !== sb) return sa - sb;
                return a.name.localeCompare(b.name);
            });
            map.set(k, arr);
        }
        return map;
    }, [depts]);

    const childDepts = useMemo(() => {
        if (!selectedDept) return [];
        return childrenOf.get(selectedDept.id) ?? [];
    }, [childrenOf, selectedDept]);

    const descendantIds = useMemo(
        () => (selectedDept ? collectDescendantIds(depts, selectedDept.id) : []),
        [depts, selectedDept],
    );

    const employeesInSelected = useMemo(() => {
        if (!selectedDept) return [];
        const q = search.trim().toLowerCase();
        return users
            .filter((u) => u.deptId === selectedDept.id)
            .filter((u) => !q || (u.fullName ?? '').toLowerCase().includes(q) || (u.username ?? '').toLowerCase().includes(q));
    }, [users, selectedDept, search]);

    const employeesInChildren = useMemo(() => {
        if (!selectedDept) return [];
        const q = search.trim().toLowerCase();
        const set = new Set(descendantIds);
        return users
            .filter((u) => u.deptId && set.has(u.deptId))
            .filter((u) => !q || (u.fullName ?? '').toLowerCase().includes(q) || (u.username ?? '').toLowerCase().includes(q));
    }, [users, selectedDept, descendantIds, search]);

    const nodeBox = (dept: Department, tone: 'primary' | 'neutral' = 'neutral') => {
        const isPrimary = tone === 'primary';
        return (
        <div
            style={{
                minWidth: isCompact ? 200 : 240,
                borderRadius: 16,
                border: isPrimary ? '1px solid #c7d2fe' : '2px solid #e5e7eb',
                background: isPrimary ? '#eef2ff' : '#fff',
                padding: '12px 14px',
                textAlign: 'center',
                boxShadow: isPrimary
                    ? '0 6px 18px rgba(79,70,229,.18)'
                    : '0 8px 20px rgba(15,23,42,.10)',
            }}
        >
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.6, color: tone === 'primary' ? '#4f46e5' : '#64748b' }}>
                {tone === 'primary' ? 'PHÒNG BAN' : 'ĐƠN VỊ'}
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a', marginTop: 2 }}>{dept.name}</div>
            <div style={{ marginTop: 8, fontSize: 12, color: '#64748b' }}>
                Trưởng phòng:{' '}
                <strong style={{ color: '#111827' }}>{dept.Head?.fullName ?? 'Chưa phân công'}</strong>
            </div>
            <div style={{ marginTop: 6, display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Tag icon={<TeamOutlined />} color="blue" style={{ marginInlineEnd: 0 }}>
                    {dept._count?.Users ?? 0} NV
                </Tag>
                <Tag color={dept.isActive ? 'green' : 'default'} style={{ marginInlineEnd: 0 }}>
                    {dept.isActive ? 'Hoạt động' : 'Ngừng'}
                </Tag>
            </div>
        </div>
        );
    };

    const clampScale = (v: number) => Math.max(0.4, Math.min(2.2, v));

    const fitToView = () => {
        const viewport = viewportRef.current;
        const content = contentRef.current;
        if (!viewport || !content) return;
        const vp = viewport.getBoundingClientRect();
        const ct = content.getBoundingClientRect();
        // contentRef is transformed; use its scroll size as a proxy for natural size
        const naturalW = content.scrollWidth || ct.width;
        const naturalH = content.scrollHeight || ct.height;
        const pad = 24;
        const sx = (vp.width - pad * 2) / Math.max(1, naturalW);
        const sy = (vp.height - pad * 2) / Math.max(1, naturalH);
        const nextScale = clampScale(Math.min(1, sx, sy));
        setScale(nextScale);
        setOffset({ x: 0, y: 0 });
    };

    useLayoutEffect(() => {
        // Fit when selected department changes or first render after load
        if (!selectedDept) return;
        // defer one tick so DOM measures are correct
        const t = window.setTimeout(() => fitToView(), 0);
        return () => window.clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedDept?.id, childDepts.length]);

    const handleOpenFullScreen = () => {
        setFullScreenOpen(true);
        // Fit after modal opens
        window.setTimeout(() => fitToView(), 50);
    };

    const renderSubTree = (dept: Department, tone: 'primary' | 'neutral' = 'neutral'): React.ReactNode => {
        const kids = childrenOf.get(dept.id) ?? [];
        return (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                {nodeBox(dept, tone)}
                <div style={{ height: 16 }} />
                {kids.length ? (
                    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                        {/* connector trunk -> horizontal branch */}
                        {kids.length > 1 && (
                            <div style={{ position: 'relative', height: 30, width: '100%' }}>
                                <div
                                    style={{
                                        position: 'absolute',
                                        left: '50%',
                                        top: 0,
                                        width: 2,
                                        height: 16,
                                        transform: 'translateX(-1px)',
                                        background: '#9ca3af',
                                    }}
                                />
                                <div
                                    style={{
                                        position: 'absolute',
                                        left: 16,
                                        right: 16,
                                        top: 16,
                                        height: 2,
                                        background: '#9ca3af',
                                    }}
                                />
                            </div>
                        )}

                        {kids.length === 1 && (
                            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
                                <div style={{ width: 2, height: 20, background: '#9ca3af' }} />
                            </div>
                        )}

                        <div
                            style={{
                                display: 'flex',
                                flexWrap: 'nowrap',
                                justifyContent: 'center',
                                gap: 14,
                                paddingBottom: 6,
                            }}
                        >
                            {kids.map((c) => (
                                <div key={c.id} style={{ position: 'relative', flex: '0 0 auto' }}>
                                    {kids.length > 1 && (
                                        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
                                            <div style={{ width: 2, height: 16, background: '#9ca3af' }} />
                                        </div>
                                    )}
                                    <div style={{ cursor: 'default' }}>{renderSubTree(c)}</div>
                                </div>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div style={{ fontSize: 12, color: 'var(--gray-400)' }}>—</div>
                )}
            </div>
        );
    };

    return (
        <div>
            <div className="page-header">
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                        <Button
                            type="text"
                            icon={<ArrowLeftOutlined />}
                            onClick={() => navigate(-1)}
                            style={{ paddingLeft: 0 }}
                        >
                            Quay lại
                        </Button>
                        <h1 className="page-title" style={{ margin: 0 }}>Sơ đồ phòng ban (Diagram)</h1>
                    </div>
                    <p className="page-subtitle">Chọn phòng ban để xem sơ đồ và nhân sự</p>
                </div>
            </div>

            <Spin spinning={loading}>
                <Row gutter={16}>
                    {/* Left: diagram */}
                    <Col xs={24} lg={employeeOpen ? 16 : 24}>
                        <Card
                            size="small"
                            title={<Space>🧩 Sơ đồ dạng diagram</Space>}
                            style={{ borderRadius: 16, boxShadow: '0 8px 24px rgba(15,23,42,0.06)' }}
                            styles={{ body: { padding: 16 } }}
                            extra={
                                <Space size={6}>
                                    <Button size="small" icon={<ZoomOutOutlined />} onClick={() => setScale(s => clampScale(Number((s / 1.12).toFixed(3))))} />
                                    <Button size="small" icon={<ZoomInOutlined />} onClick={() => setScale(s => clampScale(Number((s * 1.12).toFixed(3))))} />
                                    <Button size="small" icon={<CompressOutlined />} onClick={() => { setScale(1); setOffset({ x: 0, y: 0 }); }} />
                                    <Button size="small" icon={<ExpandOutlined />} onClick={handleOpenFullScreen}>
                                        Xem toàn bộ
                                    </Button>
                                </Space>
                            }
                        >
                            {!selectedDept ? (
                                <Empty description="Chọn phòng ban để xem sơ đồ" />
                            ) : (
                                <div
                                    ref={viewportRef}
                                    style={{
                                        borderRadius: 16,
                                        border: '1px dashed var(--border-color)',
                                        background: 'var(--bg-card-hover)',
                                        height: isCompact ? 420 : 560,
                                        overflow: 'hidden',
                                        position: 'relative',
                                        cursor: dragging ? 'grabbing' : 'grab',
                                        touchAction: 'none',
                                    }}
                                    onPointerDown={(e) => {
                                        if (e.pointerType === 'mouse' && e.button !== 0) return;
                                        if (activePointerId.current !== null) return;
                                        activePointerId.current = e.pointerId;
                                        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                                        setDragging(true);
                                        dragStart.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
                                    }}
                                    onPointerMove={(e) => {
                                        if (!dragging || !dragStart.current) return;
                                        if (activePointerId.current !== e.pointerId) return;
                                        const dx = e.clientX - dragStart.current.x;
                                        const dy = e.clientY - dragStart.current.y;
                                        setOffset({ x: dragStart.current.ox + dx, y: dragStart.current.oy + dy });
                                    }}
                                    onPointerUp={(e) => {
                                        if (activePointerId.current !== e.pointerId) return;
                                        activePointerId.current = null;
                                        setDragging(false);
                                        dragStart.current = null;
                                    }}
                                    onPointerCancel={(e) => {
                                        if (activePointerId.current !== e.pointerId) return;
                                        activePointerId.current = null;
                                        setDragging(false);
                                        dragStart.current = null;
                                    }}
                                    onDoubleClick={fitToView}
                                >
                                    <div
                                        ref={contentRef}
                                        style={{
                                            position: 'absolute',
                                            left: '50%',
                                            top: 18,
                                            transformOrigin: 'top center',
                                            transform: `translateX(-50%) translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                                            padding: 18,
                                        }}
                                    >
                                        {/* Header root */}
                                        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
                                            <div style={{ padding: '6px 14px', borderRadius: 999, background: '#0f172a', color: '#e5e7eb', fontSize: 12, fontWeight: 700 }}>
                                                {selectedDept.Parent?.name ?? 'Tập đoàn'}
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
                                            <div style={{ width: 2, height: 18, background: '#9ca3af' }} />
                                        </div>

                                        {/* Full subtree */}
                                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                                            {renderSubTree(selectedDept, 'primary')}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </Card>
                    </Col>

                    {/* Right: employees */}
                    {employeeOpen && (
                        <Col xs={24} lg={8}>
                        <Card
                            size="small"
                            title={<Space><UserOutlined /> Nhân sự</Space>}
                            style={{ borderRadius: 16, boxShadow: '0 8px 24px rgba(15,23,42,0.06)' }}
                            styles={{ body: { padding: 16, maxHeight: 640, overflow: 'auto' } }}
                            extra={
                                <Button size="small" type="text" onClick={() => setEmployeeOpen(false)} block={isCompact}>
                                    Đóng
                                </Button>
                            }
                        >
                            {!selectedDept ? (
                                <Empty description="Chọn phòng ban để xem nhân sự" />
                            ) : (
                                <>
                                    <Descriptions size="small" column={1} bordered>
                                        <Descriptions.Item label="Phòng ban">{selectedDept.name}</Descriptions.Item>
                                        <Descriptions.Item label="Trưởng phòng">{selectedDept.Head?.fullName ?? '—'}</Descriptions.Item>
                                        <Descriptions.Item label="Số NV">{selectedDept._count?.Users ?? 0}</Descriptions.Item>
                                    </Descriptions>
                                    <Divider style={{ margin: '12px 0' }} />
                                    <Input.Search
                                        placeholder="Tìm theo tên/username…"
                                        allowClear
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                    />

                                    <div style={{ marginTop: 12 }}>
                                        <div style={{ fontWeight: 700, marginBottom: 8 }}>Nhân viên phòng hiện tại</div>
                                        <List
                                            size="small"
                                            locale={{ emptyText: 'Không có nhân viên' }}
                                            dataSource={employeesInSelected}
                                            style={{ maxHeight: 220, overflow: 'auto', border: '1px solid var(--border-light)', borderRadius: 12, padding: 8 }}
                                            renderItem={(u) => (
                                                <List.Item style={{ padding: '6px 8px' }}>
                                                    <Space>
                                                        <span style={{ fontWeight: 600 }}>{u.fullName}</span>
                                                        <span style={{ color: '#94a3b8', fontSize: 12 }}>@{u.username}</span>
                                                    </Space>
                                                </List.Item>
                                            )}
                                        />
                                    </div>

                                    <div style={{ marginTop: 12 }}>
                                        <div style={{ fontWeight: 700, marginBottom: 8 }}>Nhân viên phòng con</div>
                                        <List
                                            size="small"
                                            locale={{ emptyText: 'Không có nhân viên phòng con' }}
                                            dataSource={employeesInChildren}
                                            style={{ maxHeight: 220, overflow: 'auto', border: '1px solid var(--border-light)', borderRadius: 12, padding: 8 }}
                                            renderItem={(u) => (
                                                <List.Item style={{ padding: '6px 8px' }}>
                                                    <Space>
                                                        <span style={{ fontWeight: 600 }}>{u.fullName}</span>
                                                        <span style={{ color: '#94a3b8', fontSize: 12 }}>@{u.username}</span>
                                                    </Space>
                                                </List.Item>
                                            )}
                                        />
                                    </div>
                                </>
                            )}
                        </Card>
                        </Col>
                    )}
                </Row>
                {!employeeOpen && (
                    <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
                        <Button size="small" onClick={() => setEmployeeOpen(true)}>
                            Mở nhân sự
                        </Button>
                    </div>
                )}
            </Spin>

            {/* Full-screen presentation */}
            {fullScreenOpen && (
                <div
                    style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'rgba(15,23,42,0.88)',
                        zIndex: 9999,
                        padding: isCompact ? 12 : 16,
                    }}
                    onPointerUp={() => { activePointerId.current = null; setDragging(false); dragStart.current = null; }}
                    onPointerCancel={() => { activePointerId.current = null; setDragging(false); dragStart.current = null; }}
                >
                    <div
                        style={{
                            height: '100%',
                            width: '100%',
                            borderRadius: 18,
                            background: 'var(--bg-card)',
                            display: 'flex',
                            flexDirection: 'column',
                            overflow: 'hidden',
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '12px 14px',
                                borderBottom: '1px solid var(--border-color)',
                                gap: 10,
                                flexWrap: isCompact ? 'wrap' : 'nowrap',
                            }}
                        >
                            <div style={{ fontWeight: 700 }}>Trình chiếu sơ đồ phòng ban</div>
                            <Space size={6} wrap>
                                <Button size="small" onClick={() => setScale(s => clampScale(Number((s / 1.12).toFixed(3))))} icon={<ZoomOutOutlined />} />
                                <Button size="small" onClick={() => setScale(s => clampScale(Number((s * 1.12).toFixed(3))))} icon={<ZoomInOutlined />} />
                                <Button size="small" onClick={() => { setScale(1); setOffset({ x: 0, y: 0 }); }} icon={<CompressOutlined />} />
                                <Button size="small" onClick={fitToView} icon={<ExpandOutlined />}>Xem toàn bộ</Button>
                                <Button size="small" type="primary" onClick={() => setFullScreenOpen(false)}>Thoát</Button>
                            </Space>
                        </div>

                        <div style={{ flex: 1, padding: 14 }}>
                            {!selectedDept ? (
                                <Empty description="Chưa có dữ liệu" />
                            ) : (
                                <div
                                    ref={viewportRef}
                                    style={{
                                        borderRadius: 16,
                                        border: '1px dashed var(--border-color)',
                                        background: 'var(--bg-card-hover)',
                                        height: '100%',
                                        overflow: 'hidden',
                                        position: 'relative',
                                        cursor: dragging ? 'grabbing' : 'grab',
                                        touchAction: 'none',
                                    }}
                                    onPointerDown={(e) => {
                                        if (e.pointerType === 'mouse' && e.button !== 0) return;
                                        if (activePointerId.current !== null) return;
                                        activePointerId.current = e.pointerId;
                                        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                                        setDragging(true);
                                        dragStart.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
                                    }}
                                    onPointerMove={(e) => {
                                        if (!dragging || !dragStart.current) return;
                                        if (activePointerId.current !== e.pointerId) return;
                                        const dx = e.clientX - dragStart.current.x;
                                        const dy = e.clientY - dragStart.current.y;
                                        setOffset({ x: dragStart.current.ox + dx, y: dragStart.current.oy + dy });
                                    }}
                                    onPointerUp={(e) => {
                                        if (activePointerId.current !== e.pointerId) return;
                                        activePointerId.current = null;
                                        setDragging(false);
                                        dragStart.current = null;
                                    }}
                                    onPointerCancel={(e) => {
                                        if (activePointerId.current !== e.pointerId) return;
                                        activePointerId.current = null;
                                        setDragging(false);
                                        dragStart.current = null;
                                    }}
                                    onDoubleClick={fitToView}
                                >
                                    <div
                                        ref={contentRef}
                                        style={{
                                            position: 'absolute',
                                            left: '50%',
                                            top: 18,
                                            transformOrigin: 'top center',
                                            transform: `translateX(-50%) translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                                            padding: 18,
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
                                            <div style={{ padding: '6px 14px', borderRadius: 999, background: '#0f172a', color: '#e5e7eb', fontSize: 12, fontWeight: 700 }}>
                                                {selectedDept.Parent?.name ?? 'Tập đoàn'}
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
                                            <div style={{ width: 2, height: 18, background: '#9ca3af' }} />
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                                            {renderSubTree(selectedDept, 'primary')}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default DepartmentDiagramPage;

