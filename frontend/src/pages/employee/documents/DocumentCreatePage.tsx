import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Form, Input, Select, Button, Upload, Steps, message,
    Radio, Tooltip, Tag, DatePicker, Spin, InputNumber, Tabs, Space,
} from 'antd';
import { Modal } from 'antd';
import {
    ArrowLeftOutlined, SaveOutlined, SendOutlined, FileTextOutlined,
    SettingOutlined, PaperClipOutlined, UserOutlined,
    CalendarOutlined, InfoCircleOutlined, TeamOutlined, ApartmentOutlined,
    LeftOutlined, RightOutlined, CheckCircleOutlined, SyncOutlined, SafetyCertificateOutlined,
    PlusOutlined, EditOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import documentTypeService, { DocumentType } from '@/services/documentTypeService';
import workflowService, { Workflow, WorkflowStep } from '@/services/workflowService';
import documentService from '@/services/documentService';
import departmentService, { Department } from '@/services/departmentService';
import roleService, { Role } from '@/services/roleService';
import userService, { BackendUser } from '@/services/userService';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { finalizeTemplateEditorHtml, prepareTemplateHtmlForSubmit } from '@/utils/documentTemplateHtml';
import { applyTableAwareAlignment, injectQuillPickerSearch, toggleTableInsertGrid, toggleTableQuickMenu, setupTableKeyboardHandlers, setupAutoPagination } from '@/utils/quillUtils';
import { registerQuillFormatsOnce, QUILL_FONT_WHITELIST, QUILL_SIZE_WHITELIST, QUILL_LINE_HEIGHT_WHITELIST } from '@/config/quillEditorSetup';
import PDFZoneEditor, { SignatureZone } from '@/components/pdf-signing/PDFZoneEditor';
import settingsService from '@/services/settingsService';

const { Option } = Select;

registerQuillFormatsOnce();

const WORKFLOW_COLORS = ['#3b82f6', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444'];
const URGENCY_MAP: Record<string, string> = { normal: 'thuong', urgent: 'khan', express: 'hoa_toc' };
const SECURITY_MAP: Record<string, string> = { public: 'cong_khai', secret: 'mat', top_secret: 'toi_mat' };

const stripHtmlToPlain = (html: string): string => {
    if (!html || typeof html !== 'string') return '';
    let s = html
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
    s = s
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<\/div>/gi, '\n')
        .replace(/<[^>]+>/g, ' ');
    s = s.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    return s;
};

const DocumentCreatePage: React.FC = () => {
    const navigate = useNavigate();
    const { user } = useAuthStore();
    const [form] = Form.useForm();
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isNarrowMobile = useMediaQuery('(max-width: 480px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const [messageApi, contextHolder] = message.useMessage();
    const watchedReceiverDepartmentId = Form.useWatch('receiverDepartmentId', form);
    const watchedWorkflowId = Form.useWatch('workflow', form);
    const watchedDocType = Form.useWatch('docType', form);
    const watchedTitle = Form.useWatch('title', form);
    const [currentStep, setCurrentStep] = useState(0);
    const [saving, setSaving] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [receiverInlineAlert, setReceiverInlineAlert] = useState<string | null>(null);
    const [selectedWf, setSelectedWf] = useState<number | null>(null);
    const [workflowSelectionSource, setWorkflowSelectionSource] = useState<'none' | 'auto' | 'manual'>('none');
    const [workflows, setWorkflows] = useState<Workflow[]>([]);
    const [docTypes, setDocTypes] = useState<DocumentType[]>([]);
    const [departments, setDepartments] = useState<Department[]>([]);
    const [roles, setRoles] = useState<Role[]>([]);
    const [users, setUsers] = useState<BackendUser[]>([]);
    const [loadingOpts, setLoadingOpts] = useState(false);
    const [fileList, setFileList] = useState<any[]>([]);
    const [contentTab, setContentTab] = useState<'pdf' | 'template'>('template');
    const [showSuccessAnim, setShowSuccessAnim] = useState(false);
    const [zoneEditorOpen, setZoneEditorOpen] = useState(false);
    const [selectedAttachmentUrl, setSelectedAttachmentUrl] = useState<string | null>(null);
    const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
    const [zoneEditorAttachmentId, setZoneEditorAttachmentId] = useState<number | null>(null);
    const [zoneEditorDocumentId, setZoneEditorDocumentId] = useState<number | null>(null);
    const [pendingSignatureZones, setPendingSignatureZones] = useState<Record<string, SignatureZone[]>>({});
    const reactQuillRef = useRef<ReactQuill>(null);
    const [templateZoneDraftId, setTemplateZoneDraftId] = useState<number | null>(null);

    const [generalSettings, setGeneralSettings] = useState<any>(null);
    useEffect(() => {
        settingsService.getByGroup('general').then(setGeneralSettings).catch(() => {});
    }, []);

    const allowedDocAccept = useMemo(() => {
        if (!generalSettings?.allowedExts) return '.pdf';
        const exts = generalSettings.allowedExts.split(',').map((s: string) => s.trim().toLowerCase());
        const docExts = exts.filter((x: string) => x === '.pdf');
        return docExts.length > 0 ? docExts.join(',') : '.pdf';
    }, [generalSettings]);

    const closeZoneEditorModal = React.useCallback(() => {
        setZoneEditorOpen(false);
        setSelectedAttachmentUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
        });
        setSelectedFileName(null);
        setZoneEditorAttachmentId(null);
        setZoneEditorDocumentId(null);
    }, []);

    const openZoneEditorWithPdfFile = React.useCallback((file: File, fileName: string) => {
        setSelectedAttachmentUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(file);
        });
        setSelectedFileName(fileName);
        setZoneEditorAttachmentId(null);
        setZoneEditorDocumentId(null);
        setZoneEditorOpen(true);
    }, []);

    const apiBase = (import.meta as ImportMeta & { env: Record<string, string> }).env.VITE_API_URL || '';
    const uploadBase = apiBase
        .replace(/\/api\/v1\/?$/i, '')
        .replace(/\/api\/?$/i, '')
        .replace(/\/$/, '');

    const [specificAssignees, setSpecificAssignees] = useState<Record<string, number>>({});

    const attachPdfToSignList = React.useCallback((raw: File): boolean => {
        const allowedExts = generalSettings?.allowedExts 
            ? generalSettings.allowedExts.split(',').map((s: string) => s.trim().toLowerCase())
            : ['.pdf'];
        const ext = '.' + String(raw.name ?? '').split('.').pop()?.toLowerCase();
        if (ext !== '.pdf' || !allowedExts.includes('.pdf')) {
            messageApi.warning(
                !allowedExts.includes('.pdf')
                    ? 'Định dạng .pdf không được cấu hình cho phép tải lên trong cài đặt chung của hệ thống'
                    : 'Hệ thống chỉ chấp nhận tệp trình ký có định dạng .pdf'
            );
            return false;
        }
        let added = false;
        setFileList((prev) => {
            if (prev.length >= 10) return prev;
            added = true;
            return [
                ...prev,
                {
                    uid: `pdf-${Date.now()}`,
                    name: raw.name,
                    status: 'done' as const,
                    originFileObj: raw,
                },
            ].slice(0, 10);
        });
        if (!added) {
            messageApi.warning('Đã đủ 10 tệp đính kèm. Vào tab «Tải PDF trình ký» để xóa bớt tệp.');
        }
        return added;
    }, [messageApi, generalSettings]);

    /**
     * Tab soạn thảo (template):
     * - Không yêu cầu người dùng upload/mở file PDF riêng.
     * - Hệ thống render nội dung HTML hiện tại -> PDF attachment để vẽ vùng ký đúng theo PDF xuất.
     */
    const openPdfSignatureZoneEditor = React.useCallback(async () => {
        // If user already attached a PDF manually, reuse that file.
        const firstPdfFile = fileList.find((f) => String(f.name ?? '').toLowerCase().endsWith('.pdf'));
        if (firstPdfFile?.originFileObj) {
            openZoneEditorWithPdfFile(firstPdfFile.originFileObj as File, firstPdfFile.name);
            return;
        }

        const values = form.getFieldsValue();
        if (!values.title?.trim()) {
            messageApi.warning('Vui lòng nhập tiêu đề văn bản trước khi chèn vùng ký.');
            return;
        }
        if (!values.docType) {
            messageApi.warning('Vui lòng chọn loại văn bản trước khi chèn vùng ký.');
            return;
        }
        try {
            const templateContent = getTemplateContentFromEditor();
            const submitContent = prepareTemplateHtmlForSubmit(templateContent);

            let docId = templateZoneDraftId;
            if (!docId) {
                const draft = await documentService.createDraft({
                    title: values.title,
                    documentTypeId: Number(values.docType),
                    workflowId: values.workflow ? Number(values.workflow) : undefined,
                    content: submitContent,
                    urgency: (URGENCY_MAP[values.urgency] ?? 'thuong') as 'thuong' | 'khan' | 'hoa_toc',
                    confidentiality: (SECURITY_MAP[values.security] ?? 'cong_khai') as 'cong_khai' | 'mat' | 'toi_mat',
                    notes: values.note,
                    receiverDepartmentId: values.receiverDepartmentId ? Number(values.receiverDepartmentId) : undefined,
                    contractValue: values.contractValue ? Number(values.contractValue) : undefined,
                    specificAssignees: specificAssignees,
                });
                docId = (draft as any)?.id ?? (draft as any)?.data?.id ?? null;
                if (docId) setTemplateZoneDraftId(docId);
            } else {
                await documentService.updateDraft(docId, {
                    title: values.title,
                    documentTypeId: Number(values.docType),
                    workflowId: Number(values.workflow),
                    content: submitContent,
                    urgency: (URGENCY_MAP[values.urgency] ?? 'thuong') as 'thuong' | 'khan' | 'hoa_toc',
                    confidentiality: (SECURITY_MAP[values.security] ?? 'cong_khai') as 'cong_khai' | 'mat' | 'toi_mat',
                    notes: values.note,
                    receiverDepartmentId: values.receiverDepartmentId ? Number(values.receiverDepartmentId) : undefined,
                    contractValue: values.contractValue ? Number(values.contractValue) : undefined,
                    specificAssignees: specificAssignees,
                });
            }

            if (!docId) {
                messageApi.error('Không thể tạo bản nháp để vẽ vùng ký.');
                return;
            }

            const attRes = await documentService.ensureHtmlPdfAttachment(docId, submitContent);
            // Some APIs wrap payload as { data: ... }
            const att = (attRes as any)?.data ?? (attRes as any)?.attachment ?? attRes;
            const filePath = (att as any)?.filePath ?? '';
            const fileName = (att as any)?.fileName ?? 'template.pdf';
            const attachmentId = Number((att as any)?.id ?? 0) || null;

            if (!filePath || !attachmentId) {
                messageApi.error('Không thể tạo PDF từ nội dung soạn thảo để vẽ vùng ký.');
                return;
            }

            setSelectedAttachmentUrl(`${uploadBase}${filePath}`);
            setSelectedFileName(fileName);
            setZoneEditorAttachmentId(attachmentId);
            setZoneEditorDocumentId(docId);
            setZoneEditorOpen(true);
        } catch (err: any) {
            messageApi.error(err?.response?.data?.message ?? 'Không thể tạo PDF từ nội dung soạn thảo.');
        }
    }, [
        fileList,
        form,
        messageApi,
        openZoneEditorWithPdfFile,
        specificAssignees,
        templateZoneDraftId,
        uploadBase,
    ]);

    // ─── Searchable Font Pickers ────────────────────────────────────────────
    useEffect(() => {
        if (contentTab === 'template') {
            const timer = setTimeout(() => {
                injectQuillPickerSearch();
                if (reactQuillRef.current) {
                    const quill = reactQuillRef.current.getEditor();
                    if (!quill.root?.dataset?.tableKeysSet) {
                        setupTableKeyboardHandlers(quill);
                        setupAutoPagination(quill);
                        if (quill.root) quill.root.dataset.tableKeysSet = '1';
                    }
                }
            }, 500);
            return () => clearTimeout(timer);
        }
    }, [contentTab]);

    const directorRoleId = roles.find(r => r.code === 'ROLE_DIRECTOR')?.id;
    const managerRoleId = roles.find(r => r.code === 'ROLE_MANAGER')?.id;
    const secretaryRoleId = roles.find(r => r.code === 'ROLE_SECRETARY')?.id;
    const stepTopRef = useRef<HTMLDivElement | null>(null);
    const uploadRef = useRef<HTMLDivElement | null>(null);

    const scrollToAnchor = React.useCallback((el: HTMLDivElement | null) => {
        if (!el) return;
        requestAnimationFrame(() => {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    }, []);

    // ─── Quill configuration ────────────────────────────────────────────────
    const quillModules = React.useMemo(() => ({
        toolbar: {
            container: [
                [{ font: QUILL_FONT_WHITELIST }, { size: QUILL_SIZE_WHITELIST }],
                ['bold', 'italic', 'underline', 'strike'],
                [{ color: [] }, { background: [] }],
                [{ align: '' }, { align: 'center' }, { align: 'right' }, { align: 'justify' }, { lineheight: QUILL_LINE_HEIGHT_WHITELIST }],
                [{ list: 'ordered' }, { list: 'bullet' }, { indent: '-1' }, { indent: '+1' }],
                ['blockquote', 'code-block'],
                ['link'],
                ['table', 'table-options'],
                ['clean'],
            ],
            handlers: {
                align: function (this: any, value: any) {
                    applyTableAwareAlignment(this.quill, value);
                },
                table: function (this: any) {
                    toggleTableInsertGrid(this.quill);
                },
                'table-options': function (this: any) {
                    toggleTableQuickMenu(this.quill);
                },
            },
        },
    }), []);
    useEffect(() => {
        setLoadingOpts(true);
        Promise.all([
            workflowService.getWorkflows({ limit: 1000 }),
            documentTypeService.getDocTypes({ limit: 100 }),
            departmentService.getDepartments(),
            roleService.getRoles().catch(() => []),
            userService.getUsers({ limit: 1000 }).catch(() => ({ data: [] })),
        ])
            .then(([wfs, dtRes, depts, roleRes, userRes]) => {
                const wfList = Array.isArray(wfs) ? wfs : (wfs as any).data ?? [];
                setWorkflows(
                    wfList.filter((w: any) => w.status === 'active'),
                );
                const dtList = Array.isArray(dtRes) ? dtRes : (dtRes as any).data ?? [];
                setDocTypes(dtList.filter((d: DocumentType) => d.status === 'active'));
                setDepartments(depts);
                setRoles(Array.isArray(roleRes) ? roleRes : []);
                setUsers(userRes.data || []);
            })
            .catch(() => messageApi.error('Không thể tải danh sách loại văn bản / quy trình'))
            .finally(() => setLoadingOpts(false));
    }, [messageApi]);

    // Tìm Khối của người dùng hiện tại (dùng chung cho lọc Nơi nhận và Cảnh báo)
    const userBlockId = useMemo(() => {
        let currentDeptId: number | null = user?.departmentId ? Number(user.departmentId) : null;
        let blockId: number | null = null;
        let guard = 0;
        while (currentDeptId && guard < 10) {
            guard++;
            const d = departments.find(x => x.id === currentDeptId);
            if (!d) break;
            if (d.type === 'block') { blockId = d.id; break; }
            currentDeptId = (d.parentId as number | null) ?? null;
        }
        return blockId;
    }, [user?.departmentId, departments]);

    /** Filter workflows by the first step's assignee matching the current user and their domains */
    const filteredWorkflows = useMemo(() => {
        if (!user) return workflows;
        const userRoleCode = `ROLE_${user.role}`;
        const userId = Number(user.id);

        // Get domains managed by the user (as Block Head OR Dept Manager)
        const managedDepts = departments.filter(d => d.managerId === userId);

        // Split into Direct Departments and Blocks
        const directManagedDomainIds = Array.from(new Set(
            managedDepts
                .filter(d => d.type !== 'block')
                .flatMap(d => d.Domains?.map(dm => dm.Domain?.id).filter(Boolean) ?? [])
        ));

        const blockManagedDomainIds = Array.from(new Set(
            managedDepts
                .filter(d => d.type === 'block')
                .flatMap(d => d.Domains?.map(dm => dm.Domain?.id).filter(Boolean) ?? [])
        ));

        const userManagedDomainIds = Array.from(new Set([...directManagedDomainIds, ...blockManagedDomainIds]));

        return workflows.filter(wf => {
            const steps = wf.WorkflowSteps ?? [];
            if (steps.length === 0) return true;

            const sortedSteps = [...steps].sort((a, b) => a.stepOrder - b.stepOrder);
            const firstStep = sortedSteps[0];
            const nextStep = sortedSteps[1];
            if (!firstStep) return true;

            // Strict filter for dual-role users (Block Head + Manager like Mr Nhật)
            if (wf.DomainId && userManagedDomainIds.length > 0) {
                // If it's a Manager submission (Step 2 is Block Head)
                if (nextStep?.assigneeType === 'block_head') {
                    if (!directManagedDomainIds.includes(wf.DomainId)) return false;
                }
                // If it's a Block Head submission (Step 2 is PTGD/TGD)
                else if (['ptgd', 'tgd'].includes(nextStep?.assigneeType || '')) {
                    if (!blockManagedDomainIds.includes(wf.DomainId)) return false;
                }
                // Fallback: general domain check
                else if (!userManagedDomainIds.includes(wf.DomainId)) {
                    return false;
                }
            }

            const aType = (firstStep as any).assigneeType;
            const aId = (firstStep as any).assigneeId;

            if (aType === 'role' && aId) {
                const matchRole = roles.find(r => r.id === aId);
                const roleMatch = matchRole ? matchRole.code.toUpperCase() === userRoleCode.toUpperCase() : true;

                if (roleMatch && matchRole?.code === 'ROLE_MANAGER') {
                    return true;
                }
                return roleMatch;
            }
            if (aType === 'department_head' && aId) {
                const dept = departments.find(d => d.id === aId);
                return dept?.managerId === userId;
            }
            if (aType === 'user' && aId) {
                return aId === userId;
            }

            // Leadership & Block roles
            if (['block_head', 'ptgd', 'tgd'].includes(aType)) {
                if (aId) {
                    const dept = departments.find(d => d.id === aId);
                    return dept?.managerId === userId;
                } else {
                    if (aType === 'block_head') {
                        return departments.some(d => d.type === 'block' && d.managerId === userId);
                    }
                    if (aType === 'ptgd') {
                        return departments.some(d => d.code?.startsWith('DEPT_PTGD') && d.managerId === userId);
                    }
                    if (aType === 'tgd') {
                        return departments.some(d => d.code === 'DEPT_TGD' && d.managerId === userId);
                    }
                    if (aType === 'ptgd' || aType === 'tgd') {
                        return !!(directorRoleId && roles.find(r => r.id === directorRoleId)?.code === userRoleCode);
                    }
                    return false;
                }
            }

            return true;
        });
    }, [workflows, user, roles, departments, directorRoleId]);

    const wfData = selectedWf !== null ? workflows.find(w => w.id === selectedWf) ?? null : null;

    /** Phòng ban người soạn: ưu tiên departmentId, fallback khớp tên (JWT đôi khi không có id). */
    const creatorDeptResolved = useMemo(() => {
        // 1) Ưu tiên lấy theo user id (đảm bảo khớp đúng departmentId thay vì khớp theo tên).
        const currentUserId = user?.id ? Number(user.id) : NaN;
        if (!Number.isNaN(currentUserId)) {
            const u = users.find(x => x.id === currentUserId);
            const depId = u?.Department?.id ?? (u as any)?.departmentId ?? null;
            if (depId != null) {
                const d = departments.find(dep => dep.id === depId);
                if (d) return d;
            }
        }

        // 2) Fallback theo departmentId từ JWT (nếu có).
        const deptIdFromJwt = user?.departmentId ? Number(user.departmentId) : NaN;
        if (!Number.isNaN(deptIdFromJwt)) {
            const d = departments.find(dep => dep.id === deptIdFromJwt);
            if (d) return d;
        }

        // 3) Cuối cùng fallback theo departmentName.
        const n = user?.departmentName?.trim();
        if (n) return departments.find(dep => dep.name?.trim() === n) ?? null;
        return null;
    }, [user?.id, user?.departmentId, user?.departmentName, departments, users]);

    /** Roadmap: "Trưởng phòng (Chưa chọn)" chỉ khi Nơi nhận = Ban lãnh đạo + có TP trước bước lãnh đạo (GĐ/PTGD/TGD/khối). */
    const tpBoardReceiverMismatch = useMemo(() => {
        if (!wfData) return false;
        const receiverDept = watchedReceiverDepartmentId
            ? departments.find(d => d.id === Number(watchedReceiverDepartmentId)) ?? null
            : null;
        if (!receiverDept || receiverDept.type !== 'board' || receiverDept.code === 'DEPT_HDQT') return false;
        const steps = wfData.WorkflowSteps ?? [];
        const isDeptHeadLike = (s: WorkflowStep) => {
            // Chỉ coi là "Trưởng phòng phê duyệt" đối với các bước duyệt/ký, không tính bước nộp (submit)
            if (!['review', 'approve'].includes(s.actionType)) return false;

            if (s.assigneeType === 'department_head') return true;
            if (s.assigneeType === 'role' && managerRoleId != null && s.assigneeId === managerRoleId) return true;
            const r = roles.find(x => x.id === s.assigneeId);
            return !!(s.assigneeType === 'role' && r?.name === 'Trưởng phòng');
        };
        const isLeadership = (s: WorkflowStep) => {
            if (['tgd', 'ptgd', 'block_head'].includes(s.assigneeType)) return true;
            return !!(s.assigneeType === 'role' && directorRoleId != null && s.assigneeId === directorRoleId);
        };
        const leadOrders = steps.filter(isLeadership).map(s => s.stepOrder);
        if (leadOrders.length === 0) return false;
        const firstLead = Math.min(...leadOrders);
        return steps.some(s => isDeptHeadLike(s) && s.stepOrder < firstLead);
    }, [wfData, watchedReceiverDepartmentId, departments, roles]);

    // Hint: Trưởng phòng (role TP / department_head) trước bước lãnh đạo, mà Nơi nhận là Ban lãnh đạo hoặc Khối
    const receiverBoardMismatchHint = useMemo(() => {
        if (!watchedReceiverDepartmentId || !watchedWorkflowId) return null;
        const receiverDept = departments.find(d => d.id === Number(watchedReceiverDepartmentId)) ?? null;
        if (!receiverDept) return null;
        const receiverType = receiverDept.type ?? '';
        if (!['board', 'block'].includes(receiverType)) return null;
        if (receiverDept.code === 'DEPT_HDQT') return null;

        const wf = workflows.find(w => w.id === Number(watchedWorkflowId)) ?? null;
        if (!wf) return null;

        const directorRoleId = roles.find(r => r.code === 'ROLE_DIRECTOR')?.id;
        const managerRoleId = roles.find(r => r.code === 'ROLE_MANAGER')?.id;

        const isDeptHeadLike = (s: WorkflowStep) => {
            // Chỉ coi là "Trưởng phòng phê duyệt" đối với các bước duyệt/ký, không tính bước nộp (submit)
            if (!['review', 'approve'].includes(s.actionType)) return false;

            if (s.assigneeType === 'department_head') return true;
            if (s.assigneeType === 'role' && managerRoleId != null && s.assigneeId === managerRoleId) return true;
            const r = roles.find(x => x.id === s.assigneeId);
            return !!(s.assigneeType === 'role' && r?.name === 'Trưởng phòng');
        };
        const isLeadership = (s: WorkflowStep) => {
            if (['tgd', 'ptgd', 'block_head'].includes(s.assigneeType)) return true;
            return !!(s.assigneeType === 'role' && directorRoleId != null && s.assigneeId === directorRoleId);
        };
        const steps = wf.WorkflowSteps ?? [];
        const leadOrders = steps.filter(isLeadership).map(s => s.stepOrder);
        if (leadOrders.length === 0) return null;
        const firstLead = Math.min(...leadOrders);
        const deptHeadBeforeLead = steps.some(s => isDeptHeadLike(s) && s.stepOrder < firstLead);
        if (!deptHeadBeforeLead) return null;

        const receiverLabel = receiverDept.type === 'board' ? 'Ban lãnh đạo' : 'Khối';

        const headStep = steps
            .filter(s => s.stepOrder < firstLead && isDeptHeadLike(s))
            .sort((a, b) => b.stepOrder - a.stepOrder)[0];
        let expectedDept = null as Department | null;
        if (headStep?.assigneeType === 'department_head' && headStep.assigneeId) {
            expectedDept = departments.find(d => d.id === headStep.assigneeId) ?? null;
        }
        if (!expectedDept && creatorDeptResolved?.type === 'department') {
            expectedDept = creatorDeptResolved;
        }

        return expectedDept
            ? `⚠️ Luồng có bước Trưởng phòng phê duyệt trước Lãnh đạo. Bạn đang chọn “${receiverLabel}” ở “Nơi nhận”; vui lòng chọn đúng “phòng ban cần gửi” (ví dụ: ${expectedDept.name}).`
            : `⚠️ Luồng có bước Trưởng phòng phê duyệt trước Lãnh đạo. Bạn đang chọn “${receiverLabel}” ở “Nơi nhận”; vui lòng chọn đúng “phòng ban cần gửi”.`;
    }, [watchedReceiverDepartmentId, watchedWorkflowId, departments, workflows, roles, creatorDeptResolved, managerRoleId, directorRoleId]);

    const fixedAssigneeMismatchHint = useMemo(() => {
        if (!watchedReceiverDepartmentId || !watchedWorkflowId) return null;
        const wf = workflows.find(w => w.id === Number(watchedWorkflowId)) ?? null;
        if (!wf) return null;

        const steps = wf.WorkflowSteps ?? [];
        const receiverDeptId = Number(watchedReceiverDepartmentId);

        // Chỉ cảnh báo khi step đã chỉ định cứng theo phòng ban cụ thể (không phải role động theo Nơi nhận).
        const fixedHeadStep = steps.find(s => {
            if (!['review', 'approve', 'sign'].includes(s.actionType)) return false;

            if (s.assigneeType === 'department_head') {
                return !!s.assigneeId && s.assigneeId !== receiverDeptId;
            }

            if (['block_head', 'ptgd', 'tgd'].includes(s.assigneeType)) {
                return !!s.assigneeId && s.assigneeId !== receiverDeptId;
            }

            return false;
        });

        if (fixedHeadStep && fixedHeadStep.assigneeId) {
            const targetDept = departments.find(d => d.id === fixedHeadStep.assigneeId);
            if (targetDept) {
                const title = (targetDept.type === 'block' || targetDept.type === 'board') ? 'Lãnh đạo/Trưởng khối' : 'Trưởng phòng';
                return `⚠️ Lưu ý: Quy trình này đã cấu hình cố định bước ${title} phê duyệt là của "${targetDept.name}". Việc chọn "Nơi nhận" sẽ không thay đổi người duyệt ở bước này.`;
            }
        }

        return null;
    }, [watchedReceiverDepartmentId, watchedWorkflowId, workflows, departments]);

    const leadStepReceiverHint = useMemo(() => {
        if (!watchedReceiverDepartmentId || !watchedWorkflowId) return null;
        const wf = workflows.find(w => w.id === Number(watchedWorkflowId)) ?? null;
        if (!wf) return null;

        const steps = (wf.WorkflowSteps ?? []).sort((a, b) => a.stepOrder - b.stepOrder);
        const actionableSteps = steps.filter(s => s.actionType !== 'submit');
        if (actionableSteps.length === 0) return null;

        const firstActionStep = actionableSteps[0];
        const isLeadershipStep = ['tgd', 'ptgd', 'block_head'].includes(firstActionStep.assigneeType) ||
            (firstActionStep.assigneeType === 'role' && firstActionStep.assigneeId === directorRoleId);

        if (isLeadershipStep) {
            const receiverDept = departments.find(d => d.id === Number(watchedReceiverDepartmentId));
            if (receiverDept && receiverDept.type === 'department') {
                return `ℹ️ Lưu ý: Văn bản này được cấu hình để Trưởng khối hoặc Lãnh đạo phê duyệt trực tiếp. Việc bạn chọn Nơi nhận là "${receiverDept.name}" giúp bộ phận này tiếp nhận và lưu trữ văn bản sau khi đã hoàn tất phê duyệt.`;
            }
        }
        return null;
    }, [watchedReceiverDepartmentId, watchedWorkflowId, workflows, departments, directorRoleId]);

    const workflowDrivenReceiverAlert = receiverBoardMismatchHint ?? fixedAssigneeMismatchHint ?? leadStepReceiverHint;
    const shouldShowWorkflowDrivenAlert = workflowSelectionSource === 'manual';
    const effectiveReceiverAlert = receiverInlineAlert ?? (shouldShowWorkflowDrivenAlert ? workflowDrivenReceiverAlert : null);

    /** Chặn/cảnh báo Nơi nhận Ban lãnh đạo/Khối khi luồng có TP (role/department_head) trước bước lãnh đạo (GĐ/PTGD/TGD/khối). */
    const getReceiverConflictMessage = React.useCallback(
        (receiverId?: number, wfId?: number): string | null => {
            if (!receiverId || !wfId) return null;
            const receiverDept = departments.find(d => d.id === receiverId);
            if (!receiverDept) return null;
            const receiverType = receiverDept.type ?? '';
            if (!['board', 'block'].includes(receiverType) || receiverDept.code === 'DEPT_HDQT') {
                return null;
            }
            const wf = workflows.find(w => w.id === wfId);
            if (!wf) return null;
            const directorRoleId = roles.find(r => r.code === 'ROLE_DIRECTOR')?.id;
            const managerRoleId = roles.find(r => r.code === 'ROLE_MANAGER')?.id;
            const steps = wf.WorkflowSteps ?? [];
            const isDeptHeadLike = (s: WorkflowStep) => {
                if (!['review', 'approve'].includes(s.actionType)) return false;
                if (s.assigneeType === 'department_head') return true;
                if (s.assigneeId === managerRoleId && s.assigneeType === 'role') return true;
                const r = roles.find(x => x.id === s.assigneeId);
                return !!(s.assigneeType === 'role' && r?.name === 'Trưởng phòng');
            };
            const isLeadership = (s: WorkflowStep) => {
                if (['tgd', 'ptgd', 'block_head'].includes(s.assigneeType)) return true;
                return !!(s.assigneeType === 'role' && directorRoleId != null && s.assigneeId === directorRoleId);
            };
            const leadOrders = steps.filter(isLeadership).map(s => s.stepOrder);
            if (leadOrders.length === 0) return null;
            const firstLead = Math.min(...leadOrders);
            if (!steps.some(s => isDeptHeadLike(s) && s.stepOrder < firstLead)) return null;

            const receiverLabel = receiverDept.type === 'board' ? 'Ban lãnh đạo' : 'Khối';
            const headStep = steps
                .filter(s => s.stepOrder < firstLead && isDeptHeadLike(s))
                .sort((a, b) => b.stepOrder - a.stepOrder)[0];
            let expectedDept = null as Department | null;
            if (headStep?.assigneeType === 'department_head' && headStep.assigneeId) {
                expectedDept = departments.find(d => d.id === headStep.assigneeId) ?? null;
            }
            if (!expectedDept && creatorDeptResolved?.type === 'department') {
                expectedDept = creatorDeptResolved;
            }
            return expectedDept
                ? `Quy trình yêu cầu Trưởng phòng của "${expectedDept.name}" trước khi tới bước Lãnh đạo phê duyệt. Hiện bạn đang chọn “Nơi nhận” là ${receiverLabel}. Vui lòng chọn lại “Nơi nhận” để gửi đúng luồng.`
                : `Quy trình yêu cầu Trưởng phòng trước khi tới bước Lãnh đạo phê duyệt. Hiện bạn đang chọn “Nơi nhận” là ${receiverLabel}. Vui lòng chọn lại “Nơi nhận” để gửi đúng luồng.`;
        },
        [departments, workflows, roles, creatorDeptResolved],
    );

    const formatPopupLines = (text: string, maxCharsPerLine = 58, maxLines = 3): string[] => {
        const cleaned = (text ?? '').replace(/\s+/g, ' ').trim();
        if (!cleaned) return [];
        const words = cleaned.split(' ');
        const lines: string[] = [];
        let current = '';
        for (const w of words) {
            const next = current ? `${current} ${w}` : w;
            if (next.length > maxCharsPerLine && current) {
                lines.push(current);
                current = w;
            } else {
                current = next;
            }
            if (lines.length >= maxLines) break;
        }
        if (lines.length < maxLines && current) lines.push(current);
        return lines.slice(0, maxLines);
    };

    const showErrorModal = (rawMsg: string) => {
        const lines = formatPopupLines(rawMsg);
        Modal.error({
            title: 'Không thể trình ký',
            content: (
                <div style={{ whiteSpace: 'pre-line', fontSize: 12, lineHeight: 1.35, maxWidth: 420 }}>
                    {lines.join('\n')}
                </div>
            ),
            width: isMobile ? 'calc(100vw - 24px)' : 420,
            centered: true,
            okText: 'Đóng',
        });
    };

    const loadTemplateToEditor = React.useCallback((templateHtml: string | undefined | null) => {
        const raw = templateHtml ?? '';
        const editorSafe = finalizeTemplateEditorHtml(raw);
        form.setFieldsValue({ content: editorSafe });

        // Keep sanitized value even if Quill drops unsupported parts.
        requestAnimationFrame(() => {
            const current = stripHtmlToPlain((form.getFieldValue('content') as string | undefined) ?? '');
            const sanitizedPlain = stripHtmlToPlain(editorSafe);
            if (current.length === 0 && sanitizedPlain.length > 0) {
                form.setFieldsValue({ content: editorSafe });
            }
        });
    }, [form]);

    const getTemplateContentFromEditor = React.useCallback((): string => {
        const fromForm = (form.getFieldValue('content') as string | undefined) ?? '';
        const quill = reactQuillRef.current?.getEditor?.();
        const liveHtml = (quill?.root?.innerHTML ?? '').trim();

        if (!liveHtml || liveHtml === '<p><br></p>') {
            return fromForm;
        }
        return liveHtml;
    }, [form]);

    useEffect(() => {
        // User changes selection => hide forced inline alert if any.
        setReceiverInlineAlert(null);
    }, [watchedReceiverDepartmentId, watchedWorkflowId]);

    // Template HTML được lưu trong DocumentType.template (không cần API danh sách template Word).

    // Auto-fill HTML editor content from DocumentType.template when entering template tab (nếu editor còn trống)
    useEffect(() => {
        if (contentTab !== 'template') return;
        if (!watchedDocType) return;
        const dt = docTypes.find((d) => d.id === Number(watchedDocType));
        if (!dt?.template) return;
        const cur = stripHtmlToPlain((form.getFieldValue('content') as string | undefined) ?? '');
        if (cur.length > 0) return;
        loadTemplateToEditor(dt.template);
    }, [contentTab, watchedDocType, docTypes, form, loadTemplateToEditor]);

    const handleSaveDraft = async () => {
        const values = form.getFieldsValue();
        const receiverValidationMsg = getReceiverConflictMessage(
            values.receiverDepartmentId ? Number(values.receiverDepartmentId) : undefined,
            values.workflow ? Number(values.workflow) : undefined,
        );
        if (receiverValidationMsg) {
            // Lưu nháp vẫn cho phép tạo draft, nhưng hiển thị popup cảnh báo.
            showErrorModal(receiverValidationMsg);
            setReceiverInlineAlert(receiverValidationMsg);
        }

        const workflowId = form.getFieldValue('workflow');
        if (!values.title?.trim()) { messageApi.warning('Vui lòng nhập tiêu đề văn bản'); return; }

        const proceedSave = async () => {
            setSaving(true);
            try {
                const draft = await documentService.createDraft({
                    title: values.title,
                    documentTypeId: Number(values.docType),
                    workflowId: workflowId ? Number(workflowId) : undefined,
                    content: contentTab === 'template' ? getTemplateContentFromEditor() : (values.content ?? ''),
                    urgency: (URGENCY_MAP[values.urgency] ?? 'thuong') as 'thuong' | 'khan' | 'hoa_toc',
                    confidentiality: (SECURITY_MAP[values.security] ?? 'cong_khai') as 'cong_khai' | 'mat' | 'toi_mat',
                    notes: values.note,
                    receiverDepartmentId: values.receiverDepartmentId ? Number(values.receiverDepartmentId) : undefined,
                    contractValue: values.contractValue ? Number(values.contractValue) : undefined,
                    specificAssignees: specificAssignees,
                });
                const docId = (draft as any)?.id ?? (draft as any)?.data?.id;
                if (docId && contentTab === 'pdf' && fileList.length > 0) {
                    const filesToUpload = fileList.map(f => f.originFileObj as File).filter(Boolean);
                    if (filesToUpload.length > 0) {
                        try {
                            await documentService.uploadAttachments(docId, filesToUpload, pendingSignatureZones);
                        } catch (e: any) {
                            messageApi.error(`Lỗi khi lưu file đính kèm: ${e?.response?.data?.message || e.message}`);
                        }
                    }
                }
                messageApi.success('Đã lưu bản nháp');
                navigate(-1);
            } catch (err: any) {
                messageApi.error(err?.response?.data?.message ?? 'Lưu nháp thất bại');
            } finally {
                setSaving(false);
            }
        };

        if (leadStepReceiverHint) {
            // Hiển thị thông tin nếu Bước 2 là lãnh đạo nhưng lại chọn phòng ban nhận cụ thể.
            Modal.confirm({
                title: 'Xác nhận lưu bản nháp',
                content: leadStepReceiverHint.replace('ℹ️ Lưu ý: ', ''),
                okText: 'Xác nhận lưu',
                cancelText: 'Quay lại',
                centered: true,
                onOk: proceedSave,
            });
        } else if (fixedAssigneeMismatchHint) {
            Modal.confirm({
                title: 'Xác nhận lưu bản nháp',
                content: (fixedAssigneeMismatchHint.replace('⚠️ Lưu ý: ', '') + ' Bạn có chắc chắn muốn tiếp tục?'),
                okText: 'Xác nhận',
                cancelText: 'Hủy',
                onOk: proceedSave,
                centered: true,
            });
        } else {
            await proceedSave();
        }
    };

    const handleSubmit = async () => {
        const workflowId = form.getFieldValue('workflow');
        if (!workflowId) {
            if (filteredWorkflows.length === 0) {
                showErrorModal('Không có quy trình nào phù hợp với vai trò và phòng ban của bạn. Vui lòng liên hệ với quản trị viên để được hỗ trợ.');
            } else {
                messageApi.warning('Vui lòng chọn một luồng trình ký để tiếp tục.');
            }
            return;
        }

        const proceedSubmit = async () => {
            let createdDraftId: number | null = null;
            try {
                const values = await form.validateFields();

                const receiverValidationMsg = getReceiverConflictMessage(
                    values.receiverDepartmentId ? Number(values.receiverDepartmentId) : undefined,
                    values.workflow ? Number(values.workflow) : undefined,
                );
                if (receiverValidationMsg) {
                    // Trình ký không cho phép gửi sai luồng; hiển thị popup lỗi.
                    showErrorModal(receiverValidationMsg);
                    setReceiverInlineAlert(receiverValidationMsg);
                    return;
                }

                // Validate same-person conflict between TP approve and Leader sign steps
                const samePersonMsg = getSamePersonConflict();
                if (samePersonMsg) {
                    showErrorModal(samePersonMsg);
                    return;
                }

                if (contentTab === 'template') {
                    const htmlContent = getTemplateContentFromEditor();
                    const plain = stripHtmlToPlain(htmlContent);
                    if (plain.length === 0) {
                        messageApi.warning('Vui lòng nhập nội dung soạn thảo văn bản.');
                        return;
                    }
                }

                if (contentTab === 'pdf') {
                    const hasPdf = fileList.some(
                        (f) =>
                            f.name?.toLowerCase().endsWith('.pdf') ||
                            f.fileName?.toLowerCase().endsWith('.pdf'),
                    );
                    if (!hasPdf) {
                        messageApi.warning('Vui lòng tải lên ít nhất 1 file PDF để trình ký.');
                        return;
                    }
                }

                setSubmitting(true);
                const templateContent =
                    contentTab === 'template'
                        ? getTemplateContentFromEditor()
                        : (values.content ?? '');
                const submitContent = contentTab === 'template'
                    ? prepareTemplateHtmlForSubmit(templateContent)
                    : (values.content ?? '');
                let draft;
                const draftData = {
                    title: values.title,
                    documentTypeId: Number(values.docType),
                    workflowId: Number(values.workflow),
                    content: submitContent,
                    urgency: (URGENCY_MAP[values.urgency] ?? 'thuong') as 'thuong' | 'khan' | 'hoa_toc',
                    confidentiality: (SECURITY_MAP[values.security] ?? 'cong_khai') as 'cong_khai' | 'mat' | 'toi_mat',
                    notes: values.note,
                    receiverDepartmentId: values.receiverDepartmentId ? Number(values.receiverDepartmentId) : undefined,
                    contractValue: values.contractValue ? Number(values.contractValue) : undefined,
                    specificAssignees: specificAssignees,
                };

                if (contentTab === 'template' && templateZoneDraftId) {
                    draft = await documentService.updateDraft(templateZoneDraftId, draftData);
                    createdDraftId = templateZoneDraftId;
                } else {
                    draft = await documentService.createDraft(draftData);
                    createdDraftId = (draft as any)?.id ?? (draft as any)?.data?.id ?? null;
                }
                if (createdDraftId) {
                    if (contentTab === 'pdf' && fileList.length > 0) {
                        const filesToUpload = fileList.map(f => f.originFileObj as File).filter(Boolean);
                        if (filesToUpload.length > 0) {
                            try {
                                await documentService.uploadAttachments(createdDraftId, filesToUpload, pendingSignatureZones);
                            } catch (e: any) {
                                messageApi.error(`Lỗi khi lưu file đính kèm: ${e?.response?.data?.message || e.message}`);
                            }
                        }
                    }
                    await documentService.submitDoc(createdDraftId);
                }
                
                setShowSuccessAnim(true);
                setTimeout(() => {
                    messageApi.success('Đã trình ký thành công');
                    setTimeout(() => navigate('/documents/' + createdDraftId), 1200);
                }, 1500);
                
            } catch (err: any) {
                if (createdDraftId) {
                    try {
                        await documentService.deleteDocument(createdDraftId);
                    } catch {
                        // ignore rollback failures
                    }
                }
                if (err?.errorFields) {
                    messageApi.error('Vui lòng kiểm tra lại thông tin');
                } else {
                    let rawMsg = err?.response?.data?.message ?? 'Trình ký thất bại';
                    if (err?.response?.status === 413 || rawMsg.toLowerCase().includes('request entity too large')) {
                        rawMsg = 'kích thước ảnh hoặc nội dung quá lớn, vui lòng nén ảnh hoặc chia nhỏ trước khi thao tác.';
                    }
                    // Fallback: if backend resolver fails (missing department_head, etc.)
                    // show inline message under "Lưu ý quan trọng".
                    if (rawMsg.includes('Không tìm thấy người xử lý phù hợp')) {
                        setReceiverInlineAlert(rawMsg);
                    }
                    showErrorModal(rawMsg);
                }
            } finally {
                setSubmitting(false);
            }
        };

        if (leadStepReceiverHint) {
            // Cảnh báo informational trước khi trình ký
            Modal.confirm({
                title: 'Xác nhận trình ký',
                content: leadStepReceiverHint.replace('ℹ️ Lưu ý: ', ''),
                okText: 'Xác nhận trình ký',
                cancelText: 'Quay lại',
                centered: true,
                onOk: proceedSubmit,
            });
        } else if (fixedAssigneeMismatchHint) {
            Modal.confirm({
                title: 'Xác nhận trình ký',
                content: (fixedAssigneeMismatchHint.replace('⚠️ Lưu ý: ', '') + ' Bạn có chắc chắn muốn tiếp tục?'),
                okText: 'Xác nhận',
                cancelText: 'Hủy',
                onOk: proceedSubmit,
                centered: true,
            });
        } else {
            await proceedSubmit();
        }
    };

    const STEPS = [
        { title: 'Thông tin', description: 'Tiêu đề, loại, số hiệu', icon: <FileTextOutlined /> },
        { title: 'Nội dung', description: 'Soạn nội dung, đính kèm', icon: <SettingOutlined /> },
        { title: 'Luồng ký', description: 'Chọn quy trình xử lý', icon: <ApartmentOutlined /> },
    ];

    const ACTION_CFG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
        submit: { label: 'Trình ký', color: '#0ea5e9', bg: '#f0f9ff', border: '#bae6fd', icon: <SendOutlined /> },
        review: { label: 'Duyệt xét', color: '#3b82f6', bg: '#eff6ff', border: '#bfdbfe', icon: <SyncOutlined /> },
        approve: { label: user?.role === 'MANAGER' ? 'Ký duyệt' : 'Phê duyệt', color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0', icon: <CheckCircleOutlined /> },
        sign: { label: 'Ký số', color: '#4f46e5', bg: '#eef2ff', border: '#c7d2fe', icon: <SafetyCertificateOutlined /> },
        publish: { label: 'Ban hành', color: '#8b5cf6', bg: '#f5f3ff', border: '#ddd6fe', icon: <SendOutlined /> },
    };

    const STEP_ACTION_LABEL: Record<string, string> = {
        submit: 'Trình ký', review: 'Xét duyệt', approve: user?.role === 'MANAGER' ? 'Ký duyệt' : 'Phê duyệt', sign: 'Ký số', publish: 'Ban hành',
    };

    const getAssigneeLabel = React.useCallback((
        aType: string,
        aId?: number,
        stepId?: number,
        order?: number,
    ): string => {
        if (stepId != null) {
            const pickedId = specificAssignees[String(stepId)];
            if (pickedId) {
                const picked = users.find(u => u.id === pickedId);
                if (picked) {
                    // Apply role prefixes for manually selected users to match auto-resolved style
                    if (aType === 'role') {
                        const role = roles.find(r => r.id === aId);
                        const isManager = role && (role.code === 'ROLE_MANAGER' || role.name === 'Trưởng phòng');
                        const isSecretary = role && (role.code === 'ROLE_SECRETARY' || role.name === 'Văn thư');

                        if (isManager && order !== 1) return `Trưởng phòng — ${picked.fullName}`;
                        if (isSecretary) return `Văn thư — ${picked.fullName}`;
                    }
                    return picked.fullName;
                }
            }
        }

        const ASSIGN_TYPES_ALLOW_NO_ID = ['department_head', 'tgd', 'ptgd', 'block_head'];
        if (!ASSIGN_TYPES_ALLOW_NO_ID.includes(aType) && !aId) return 'Chưa chọn';

        const receiverDeptId = form.getFieldValue('receiverDepartmentId');
        const receiverDept = receiverDeptId ? departments.find(d => d.id === receiverDeptId) : null;
        const creatorDept = creatorDeptResolved;

        const isManagerRole = (r: Role | undefined) =>
            !!(r && (r.code === 'ROLE_MANAGER' || r.name === 'Trưởng phòng'));

        if (aType === 'department_head') {
            // Nếu step đã cấu hình "Trưởng phòng cụ thể" (aId = departmentId) thì luôn ưu tiên hiển thị theo cấu hình.
            const configuredDept = aId ? departments.find(d => d.id === aId) : null;
            if (configuredDept) {
                return configuredDept.type === 'board'
                    ? 'Trưởng phòng (Chưa chọn)'
                    : `TP. ${configuredDept.name}`;
            }

            // Đối với Bước 1 (Trình văn bản), luôn ưu tiên người tạo/phòng người tạo (Sender side)
            // Kế từ Bước 2 trở đi, nếu có Phòng ban nhận, ưu tiên hiển thị theo bên nhận (Receiver side)
            const targetDept = (order === 1 || !receiverDept) ? creatorDept : receiverDept;

            if (targetDept) {
                if (targetDept.type === 'department') return `TP. ${targetDept.name}`;
                if (targetDept.type === 'board' && tpBoardReceiverMismatch) return 'Trưởng phòng (Chưa chọn)';
            }
            return 'Trưởng phòng (Chưa chọn)';
        }
        if (aType === 'role') {
            const role = roles.find(r => r.id === aId);
            if (isManagerRole(role)) {
                // Hiển thị đúng người giữ vai trò "Trưởng phòng" theo phòng ban đích (giống backend resolve).
                // Nếu order === 1, luôn lấy phòng người tạo. Nếu order > 1, ưu tiên phòng nhận.
                const targetDeptId = (order === 1 || !receiverDept)
                    ? (creatorDept?.type === 'department' ? creatorDept.id : null)
                    : receiverDept.id;

                const managerUser = targetDeptId
                    ? users.find(u => u.status === 'active' && u.Role?.id === aId && u.Department?.id === targetDeptId)
                    : null;

                if (managerUser?.fullName) {
                    // Đối với bước trình ký của người tạo là TP, hiển thị chính xác tên họ
                    if (order === 1) return managerUser.fullName;
                    return `Trưởng phòng — ${managerUser.fullName}`;
                }

                // Fallback theo loại nơi nhận để tránh nhầm cấp (Ban lãnh đạo / Khối).
                if (receiverDept?.type === 'board' && tpBoardReceiverMismatch) return 'Trưởng phòng (Chưa chọn)';
                if (receiverDept?.type === 'department') return `Trưởng phòng (${receiverDept.name})`;
                if (creatorDept?.type === 'department') return `Trưởng phòng (${creatorDept.name})`;
                return role?.name ?? 'Trưởng phòng';
            }
            return role?.name ?? `Vai trò #${aId}`;
        }
        if (aType === 'user') {
            const u = users.find(u => u.id === aId);
            return u?.fullName ?? `Người dùng #${aId}`;
        }
        if (aType === 'tgd') {
            const dept = departments.find(d => d.code === 'DEPT_TGD');
            if (dept?.managerId) {
                const m = users.find(u => u.id === dept.managerId);
                if (m) return `${m.fullName} — ${dept.name}`;
            }
            return 'Tổng Giám đốc';
        }
        if (aType === 'ptgd') {
            if (aId) {
                // If a specific PTGD department was chosen in config, use its manager
                const dept = departments.find(d => d.id === aId);
                if (dept?.managerId) {
                    const m = users.find(u => u.id === dept.managerId);
                    if (m) return `${m.fullName} — ${dept.name}`;
                }
                return dept ? `Phó TGĐ — ${dept.name}` : 'Phó Tổng Giám đốc';
            }
            // If selecting a PTGD user manually (role step), find their managed PTGD department
            const managedPtgdDept = departments.find(d => d.managerId === aId && d.code?.startsWith('DEPT_PTGD'));
            if (managedPtgdDept) {
                const m = users.find(u => u.id === aId);
                if (m) return `${m.fullName} — ${managedPtgdDept.name}`;
            }
            return 'Phó Tổng Giám đốc';
        }
        if (aType === 'block_head') {
            if (aId) {
                const dept = departments.find(d => d.id === aId);
                if (dept?.managerId) {
                    const m = users.find(u => u.id === dept.managerId);
                    if (m) return `${m.fullName} — ${dept.name}`;
                }
                return dept ? `Trưởng khối — ${dept.name}` : 'Trưởng khối';
            }
            const managedBlockDept = departments.find(d => d.managerId === aId && d.type === 'block');
            if (managedBlockDept) {
                const m = users.find(u => u.id === aId);
                if (m) return `${m.fullName} — ${managedBlockDept.name}`;
            }
            return 'Trưởng khối';
        }
        return aId ? `#${aId}` : '—';
    }, [roles, departments, users, form, creatorDeptResolved, tpBoardReceiverMismatch, specificAssignees]);

    /** Get candidates for Leadership roles */
    const getLeadershipCandidates = React.useCallback((aType: string) => {
        if (aType === 'tgd') {
            const tgdDept = departments.find(d => d.code === 'DEPT_TGD');
            if (!tgdDept?.managerId) return [];
            return users.filter(u => u.status === 'active' && u.id === tgdDept.managerId);
        }
        if (aType === 'ptgd') {
            // Find all PTGD departments
            const ptgdDepts = departments.filter(d => d.code?.startsWith('DEPT_PTGD'));
            const ptgdManagerIds = ptgdDepts.map(d => d.managerId).filter(Boolean);
            return users.filter(u => u.status === 'active' && ptgdManagerIds.includes(u.id));
        }
        if (aType === 'block_head') {
            const blockDepts = departments.filter(d => d.type === 'block');
            const blockManagerIds = blockDepts.map(d => d.managerId).filter(Boolean);
            return users.filter(u => u.status === 'active' && blockManagerIds.includes(u.id));
        }
        return [];
    }, [departments, users]);

    const directorCandidates = useMemo(() => {
        if (!directorRoleId) return [];
        return users.filter(u => u.status === 'active' && u.Role?.code === 'ROLE_DIRECTOR');
    }, [users, directorRoleId]);

    const managerCandidates = useMemo(() => {
        if (!managerRoleId) return [];
        return users.filter(u => u.status === 'active' && u.Role?.code === 'ROLE_MANAGER');
    }, [users, managerRoleId]);

    const secretaryCandidates = useMemo(() => {
        if (!secretaryRoleId) return [];
        return users.filter(u => u.status === 'active' && u.Role?.code === 'ROLE_SECRETARY');
    }, [users, secretaryRoleId]);

    const publisherCandidates = useMemo(() => {
        const publisherRoles = ['ROLE_SECRETARY', 'ROLE_MANAGER', 'ROLE_DIRECTOR', 'ROLE_ADMIN'];
        return users.filter(u => u.status === 'active' && u.Role?.code && publisherRoles.includes(u.Role.code));
    }, [users]);

    // LeaderType được dùng cho UI chọn lãnh đạo trước đây; hiện UI đã gộp vào 1 dropdown nên không cần giữ type nữa.

    const defaultDirectorUserId = useMemo(() => {
        // Ưu tiên PTGD trước (đúng với yêu cầu UX)
        const ptgdDepts = departments.filter(d => d.code?.startsWith('DEPT_PTGD'));
        const ptgdDeptIds = ptgdDepts.map(d => d.id);
        const anyPtUser = directorCandidates.find(u => u.Department?.id && ptgdDeptIds.includes(u.Department.id));
        if (anyPtUser?.id) return anyPtUser.id;

        const tgdDept = departments.find(d => d.code === 'DEPT_TGD');
        if (tgdDept?.id) {
            const anyTgdUser = directorCandidates.find(u => u.Department?.id === tgdDept.id);
            if (anyTgdUser?.id) return anyTgdUser.id;
        }

        return directorCandidates[0]?.id ?? null;
    }, [departments, directorCandidates]);

    const defaultPtgdUserId = useMemo(() => {
        const anyPt = departments.find(d => d.code?.startsWith('DEPT_PTGD'));
        return anyPt?.managerId ?? null;
    }, [departments]);

    const defaultBlockHeadUserId = useMemo(() => {
        const startDeptId = watchedReceiverDepartmentId
            ? Number(watchedReceiverDepartmentId)
            : creatorDeptResolved?.id;
        if (!startDeptId) return null;

        let currentDeptId: number | null = startDeptId;
        let guard = 0;
        while (currentDeptId && guard < 20) {
            guard += 1;
            const dept = departments.find(d => d.id === currentDeptId);
            if (!dept) break;
            if (dept.type === 'block') return dept.managerId ?? null;
            currentDeptId = (dept.parentId as number | null | undefined) ?? null;
        }
        return null;
    }, [watchedReceiverDepartmentId, creatorDeptResolved, departments]);

    /**
     * Resolve the expected userId for a workflow step based on its assigneeType/assigneeId.
     * Used to detect when the same person is assigned to consecutive TP → Lãnh đạo steps.
     */
    const resolveStepAssigneeUserId = React.useCallback((step: WorkflowStep): number | null => {
        // Step 1 check (Creator/Submitter)
        if (step.actionType === 'submit') {
            return user?.id ? Number(user.id) : null;
        }

        // Check specificAssignees override first
        const overrideId = specificAssignees[String(step.id)];
        if (overrideId) return overrideId;

        const receiverDeptId = form.getFieldValue('receiverDepartmentId');
        const receiverDept = receiverDeptId ? departments.find(d => d.id === receiverDeptId) : null;
        const creatorDept = creatorDeptResolved;

        if (step.assigneeType === 'department_head') {
            const deptId = step.assigneeId ?? receiverDept?.id ?? (creatorDept?.type === 'department' ? creatorDept.id : null);
            if (!deptId) return null;
            const dept = departments.find(d => d.id === deptId);
            return dept?.managerId ?? null;
        }
        if (step.assigneeType === 'role') {
            const isManager = managerRoleId != null && step.assigneeId === managerRoleId;
            if (isManager) {
                const targetDeptId = receiverDept?.id ?? (creatorDept?.type === 'department' ? creatorDept.id : null);
                const managerUser = targetDeptId
                    ? users.find(u => u.status === 'active' && u.Role?.id === step.assigneeId && u.Department?.id === targetDeptId)
                    : null;
                return managerUser?.id ?? null;
            }
            if (directorRoleId != null && step.assigneeId === directorRoleId) {
                return defaultDirectorUserId ?? null;
            }
            return null;
        }
        if (step.assigneeType === 'block_head') {
            return defaultBlockHeadUserId ?? null;
        }
        if (step.assigneeType === 'tgd') {
            const dept = departments.find(d => d.code === 'DEPT_TGD');
            return dept?.managerId ?? null;
        }
        if (step.assigneeType === 'ptgd') {
            return defaultPtgdUserId ?? null;
        }
        if (step.assigneeType === 'user') {
            return step.assigneeId ?? null;
        }
        return null;
    }, [specificAssignees, departments, users, creatorDeptResolved, form, managerRoleId, directorRoleId, defaultDirectorUserId, defaultBlockHeadUserId, defaultPtgdUserId, user?.id]);

    /**
     * Validate that consecutive steps don't have the same person.
     * Returns an error message if conflict found, or null if OK.
     */
    const getSamePersonConflict = React.useCallback((): string | null => {
        if (!wfData) return null;
        const steps = [...(wfData.WorkflowSteps ?? [])].sort((a, b) => a.stepOrder - b.stepOrder);

        for (let i = 0; i < steps.length - 1; i++) {
            const stepA = steps[i];
            const stepB = steps[i + 1];

            // Only check if B is an approval/signing step
            if (!['review', 'approve', 'sign'].includes(stepB.actionType)) continue;

            const userA = resolveStepAssigneeUserId(stepA);
            const userB = resolveStepAssigneeUserId(stepB);

            if (userA && userB && userA === userB) {
                // Specific case for Block Head + Manager conflict requested by user
                if (stepA.actionType === 'submit' && i === 0) {
                    return "Trưởng phòng này là trưởng khối và là người tạo văn bản vui lòng chọn TK khác";
                }

                const userName = users.find(u => u.id === userA)?.fullName ?? `User #${userA}`;
                return `Bước "${stepA.stepName}" trùng với bước "${stepB.stepName}" (${userName}). Vui lòng chọn người xử lý khác để đảm bảo tính khách quan.`;
            }
        }
        return null;
    }, [wfData, resolveStepAssigneeUserId, users]);

    const shouldShowLeaderPickerForStep = React.useCallback((step: WorkflowStep) => {
        // 1. Nếu là vai trò Lãnh đạo/Trưởng khối chung (không ID) => Luôn cho chọn người cụ thể (kể cả bước Trình ký)
        if (directorRoleId != null && step.assigneeType === 'role' && step.assigneeId === directorRoleId) return true;
        if (step.assigneeType === 'block_head' && step.assigneeId == null) return true;
        if (step.assigneeType === 'ptgd' && !step.assigneeId) return true;
        if (step.assigneeType === 'tgd' && !step.assigneeId) return true;

        // 2. Đặc thù cho bước Ban hành (Publish) gán role chung
        if (step.actionType === 'publish' && step.assigneeType === 'role') {
            if (!step.assigneeId) return true;
            if ([secretaryRoleId, managerRoleId, directorRoleId].includes(step.assigneeId)) return true;
        }

        // 3. Mặc định: Bước "Trình ký" do người soạn thảo thực hiện, không cần chọn lãnh đạo
        if (step.actionType === 'submit') return false;

        return false;
    }, [directorRoleId, managerRoleId, secretaryRoleId]);

    // Default chọn "lãnh đạo mặc định" để người dùng không phải thao tác nếu không muốn đổi.
    useEffect(() => {
        if (!wfData) return;
        const steps = wfData.WorkflowSteps ?? [];

        setSpecificAssignees(prev => {
            let changed = false;
            const next = { ...prev };

            for (const step of steps) {
                if (!shouldShowLeaderPickerForStep(step)) continue;
                const key = String(step.id);
                if (next[key]) continue;

                if (directorRoleId != null && step.assigneeType === 'role' && step.assigneeId === directorRoleId) {
                    if (defaultDirectorUserId != null) {
                        next[key] = defaultDirectorUserId;
                        changed = true;
                    }
                }

                if (step.assigneeType === 'block_head' && step.assigneeId == null) {
                    if (defaultBlockHeadUserId != null) {
                        next[key] = defaultBlockHeadUserId;
                        changed = true;
                    }
                }

                if (step.assigneeType === 'ptgd' && !step.assigneeId) {
                    if (defaultPtgdUserId != null) {
                        next[key] = defaultPtgdUserId;
                        changed = true;
                    }
                }

                if (step.assigneeType === 'tgd' && !step.assigneeId) {
                    const tgdDept = departments.find(d => d.code === 'DEPT_TGD');
                    const tgdManagerId = tgdDept?.managerId ?? null;
                    if (tgdManagerId != null) {
                        next[key] = tgdManagerId;
                        changed = true;
                    }
                }

                if (step.actionType === 'publish' && step.assigneeType === 'role') {
                    let defaultPubId = null;
                    if (step.assigneeId === directorRoleId) {
                        defaultPubId = defaultDirectorUserId;
                    } else if (step.assigneeId === managerRoleId) {
                        defaultPubId = managerCandidates[0]?.id || null;
                    } else if (step.assigneeId === secretaryRoleId || !step.assigneeId) {
                        defaultPubId = secretaryCandidates[0]?.id || (publisherCandidates.find(u => u.Role?.code === 'ROLE_SECRETARY')?.id) || publisherCandidates[0]?.id || null;
                    }

                    if (defaultPubId) {
                        next[key] = defaultPubId;
                        changed = true;
                    }
                }
            }

            return changed ? next : prev;
        });
    }, [wfData, defaultDirectorUserId, defaultPtgdUserId, defaultBlockHeadUserId, shouldShowLeaderPickerForStep, directorRoleId, managerRoleId, secretaryRoleId, departments, publisherCandidates, managerCandidates, secretaryCandidates]);

    // ─── Shared section-header component ─────────────────────────────
    const SectionHeader = ({ color, icon, title, badge, badgeColor, mb = 20, extra }: {
        color: string; icon: React.ReactNode; title: string;
        badge: string; badgeColor: string; mb?: number; extra?: React.ReactNode;
    }) => (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: mb, width: '100%', alignSelf: 'stretch' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                <div style={{ width: 4, height: 20, background: color, borderRadius: 4, flexShrink: 0 }} />
                <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--gray-800)', display: 'flex', alignItems: 'center', minWidth: 0 }}>
                    <span style={{ marginRight: 6, color }}>{icon}</span>
                    {title}
                </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                {extra}
                <Tag color={badgeColor} style={{ fontSize: 11, margin: 0 }}>{badge}</Tag>
            </div>
        </div>
    );

    return (
        <div style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            minHeight: 'calc(100vh - 100px)', // Increased subtraction slightly to ensure no scrollbar on small content
        }}>
            {contextHolder}
            
            {/* Success Overlay Animation */}
            {showSuccessAnim && (
                <div style={{
                    position: 'fixed', inset: 0, zIndex: 9999,
                    background: 'rgba(255, 255, 255, 0.95)',
                    display: 'flex', flexDirection: 'column',
                    alignItems: 'center', justifyContent: 'center',
                    animation: 'fadeIn 0.3s ease-out'
                }}>
                    <CheckCircleOutlined style={{ 
                        fontSize: 80, 
                        color: '#10b981', 
                        animation: 'popIn 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275)'
                    }} />
                    <h2 style={{ 
                        marginTop: 24, 
                        color: '#047857', 
                        fontWeight: 700, 
                        fontSize: 24,
                        animation: 'slideUpFade 0.5s ease-out 0.3s both'
                    }}>
                        Trình ký thành công!
                    </h2>
                    <p style={{
                        marginTop: 8,
                        color: '#64748b',
                        fontSize: 15,
                        animation: 'slideUpFade 0.5s ease-out 0.4s both'
                    }}>
                        Hệ thống đang chuyển hướng...
                    </p>
                    <style>{`
                        @keyframes popIn {
                            0% { transform: scale(0); opacity: 0; }
                            50% { transform: scale(1.2); }
                            100% { transform: scale(1); opacity: 1; }
                        }
                        @keyframes slideUpFade {
                            0% { transform: translateY(20px); opacity: 0; }
                            100% { transform: translateY(0); opacity: 1; }
                        }
                    `}</style>
                </div>
            )}

            <div ref={stepTopRef} />
            {/* ─── Header ──────────────────────────────────────────────── */}
            <div
                className="page-header"
                style={{
                    alignItems: isMobile ? 'stretch' : 'center',
                    flexDirection: isMobile ? 'column' : 'row',
                    gap: isMobile ? 12 : 0,
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
                    <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)} style={{ borderRadius: 8 }} />
                    <div>
                        <h1 className="page-title" style={{ marginBottom: 2 }}>{'Tạo mới văn bản'}</h1>
                        <p className="page-subtitle" style={{ marginBottom: 0 }}>{'Soạn thảo nội dung và chọn luồng ký để phát hành văn bản'}</p>
                    </div>
                </div>

                <div style={{ flex: 1, padding: isMobile ? '0' : '0 40px', maxWidth: 800, width: '100%' }}>
                    <Steps
                        current={currentStep}
                        items={STEPS.map((s, i) => ({
                            title: <span style={{ fontSize: 13, fontWeight: 700 }}>{s.title}</span>,
                            description: isNarrowMobile ? null : <span style={{ fontSize: 11 }}>{s.description}</span>,
                            icon: s.icon,
                            disabled: i > currentStep && (!watchedTitle || !watchedDocType)
                        }))}
                        size="small"
                        direction={isNarrowMobile ? 'vertical' : 'horizontal'}
                        responsive
                        onChange={async (nextStepIndex) => {
                            if (nextStepIndex > currentStep) {
                                try {
                                    if (currentStep === 0) {
                                        await form.validateFields(['title', 'docType']);
                                    }
                                    if (currentStep === 1 && nextStepIndex >= 2) {
                                        if (contentTab === 'pdf') {
                                            const hasPdf = fileList.some(
                                                (f) =>
                                                    f.name?.toLowerCase().endsWith('.pdf') ||
                                                    f.fileName?.toLowerCase().endsWith('.pdf'),
                                            );
                                            if (!hasPdf) {
                                                messageApi.warning('Vui lòng tải lên ít nhất 1 file PDF để tiếp tục.');
                                                return;
                                            }
                                        }
                                        await form.validateFields(['workflow']);
                                    }
                                    setCurrentStep(nextStepIndex);
                                    if (nextStepIndex === 1) scrollToAnchor(uploadRef.current ?? stepTopRef.current);
                                    else scrollToAnchor(stepTopRef.current);
                                } catch (e: any) {
                                    if (e.errorFields) {
                                        messageApi.error('Vui lòng điền đủ thông tin bắt buộc');
                                    } else {
                                        console.error(e);
                                    }
                                }
                            } else {
                                setCurrentStep(nextStepIndex);
                                scrollToAnchor(stepTopRef.current);
                            }
                        }}
                    />
                </div>
            </div>

            <Form
                form={form}
                layout="vertical"
                size="middle"
                className="form-compact"
                style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, maxWidth: '100%' }}
                preserve={true}
            >
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: (isMobile || isTablet) ? '1fr' : '1fr 344px',
                        gap: 16,
                        alignItems: 'flex-start',
                        flex: 1,
                        paddingBottom: isMobile ? 120 : 40,
                        minWidth: 0,
                        maxWidth: '100%',
                    }}
                >

                    {/* ─── Main column ───────────────────────────────── */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>

                        {/* Step 0: Thông tin */}
                        <div
                            className="content-card"
                            style={{
                                padding: 24,
                                animation: 'fadeIn 0.3s ease-in-out',
                                display: currentStep === 0 ? 'block' : 'none',
                                overflow: 'visible',
                                maxWidth: '100%',
                            }}
                        >
                            <SectionHeader color="var(--primary)" icon={<FileTextOutlined />}
                                title={'Thông tin chung'} badge={'Bước 1'} badgeColor="blue" />

                            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)', gap: 12 }}>
                                <Form.Item label={'Tiêu đề'} name="title"
                                    rules={[{ required: true, message: 'Vui lòng nhập tiêu đề' }]}
                                    style={{ gridColumn: isMobile ? 'span 1' : 'span 2' }}>
                                    <Input placeholder={'Nhập tiêu đề văn bản'}
                                        suffix={<Tooltip title={'Tóm tắt nội dung chính của văn bản'}><InfoCircleOutlined style={{ color: '#94a3b8' }} /></Tooltip>}
                                    />
                                </Form.Item>

                                <Form.Item label={'Loại văn bản'} name="docType"
                                    rules={[{ required: true, message: 'Vui lòng chọn loại văn bản' }]}>
                                    <Select placeholder={'Chọn loại văn bản'} loading={loadingOpts}
                                        onChange={(val: number) => {
                                            const dt = docTypes.find(d => d.id === val);

                                            // Auto-set default workflow
                                            if (dt?.defaultWorkflowId) {
                                                const isAllowed = filteredWorkflows.some(w => w.id === dt.defaultWorkflowId);
                                                if (isAllowed) {
                                                    form.setFieldsValue({ workflow: dt.defaultWorkflowId });
                                                    setSelectedWf(dt.defaultWorkflowId);
                                                    setWorkflowSelectionSource('auto');
                                                }
                                            }

                                            // Auto-load template if editor is empty
                                            if (dt?.template) {
                                                const currentContent = getTemplateContentFromEditor();
                                                const plain = stripHtmlToPlain(currentContent);

                                                if (plain.length === 0) {
                                                    loadTemplateToEditor(dt.template);
                                                    setTemplateZoneDraftId(null); // Reset draft ID for new template
                                                    messageApi.info(`Đã tự động nạp mẫu cho loại văn bản: ${dt.name}`);
                                                } else {
                                                    Modal.confirm({
                                                        title: 'Nạp biểu mẫu?',
                                                        content: 'Hệ thống tìm thấy biểu mẫu cho loại văn bản này. Bạn có muốn nạp mẫu mới và ghi đè nội dung hiện tại không?',
                                                        okText: 'Nạp mẫu (Ghi đè)',
                                                        cancelText: 'Giữ nội dung cũ',
                                                        onOk: () => {
                                                            loadTemplateToEditor(dt.template!);
                                                            setTemplateZoneDraftId(null); // Reset draft ID for new template
                                                            messageApi.success('Đã nạp biểu mẫu mới.');
                                                        }
                                                    });
                                                }
                                            } else {
                                                // Nếu loại văn bản mới không có template, cũng nên reset draft ID
                                                setTemplateZoneDraftId(null);
                                            }
                                        }}>
                                        {docTypes.map(dt => <Select.Option key={dt.id} value={dt.id}>{dt.name}</Select.Option>)}
                                    </Select>
                                </Form.Item>

                                <Form.Item label={<>{'Số/Ký hiệu'} <span style={{ color: '#94a3b8', fontWeight: 400, fontSize: 12 }}>{'(Sinh tự động nếu để trống)'}</span></>} name="number">
                                    <Input placeholder={'Nhập số/ký hiệu (nếu có)'} style={{ fontFamily: 'monospace' }} />
                                </Form.Item>

                                <Form.Item label={'Độ khẩn'} name="urgency" initialValue="normal">
                                    <Select>
                                        <Option value="normal">{'Thường'}</Option>
                                        <Option value="urgent"><Tag color="orange" style={{ margin: 0 }}>{'Khẩn'}</Tag></Option>
                                        <Option value="express"><Tag color="red" style={{ margin: 0 }}>{'Hỏa tốc'}</Tag></Option>
                                    </Select>
                                </Form.Item>

                                <Form.Item label={'Độ mật'} name="security" initialValue="public">
                                    <Select>
                                        <Option value="public">{'Công khai'}</Option>
                                        <Option value="secret">{'Mật'}</Option>
                                        <Option value="top_secret">{'Tối mật'}</Option>
                                    </Select>
                                </Form.Item>

                                <Form.Item label={'Ngày hiệu lực'} name="effectiveDate"
                                    tooltip={'Ngày văn bản bắt đầu có hiệu lực'}>
                                    <DatePicker style={{ width: '100%' }} placeholder={'Chọn ngày'}
                                        format="DD/MM/YYYY" suffixIcon={<CalendarOutlined />} />
                                </Form.Item>

                                <Form.Item label={'Ngày hết hạn'} name="expiryDate"
                                    tooltip={'Ngày văn bản hết hiệu lực'}>
                                    <DatePicker style={{ width: '100%' }} placeholder={'Chọn ngày'}
                                        format="DD/MM/YYYY" suffixIcon={<CalendarOutlined />} />
                                </Form.Item>

                                <Form.Item label={'Phòng ban / Đơn vị soạn thảo'} name="department"
                                    initialValue={user?.departmentName}>
                                    <Input disabled prefix={<TeamOutlined style={{ color: '#94a3b8' }} />} />
                                </Form.Item>

                                <Form.Item label="Giá trị hợp đồng (nếu có)" name="contractValue">
                                    <InputNumber
                                        placeholder="Ví dụ: 1000000000"
                                        suffix="VNĐ"
                                        style={{ width: '100%' }}
                                        formatter={value => `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
                                        parser={(value) => value?.replace(/\D/g, '') as any}
                                    />
                                </Form.Item>

                                <Form.Item label="Nơi nhận" name="receiverDepartmentId"
                                    help={(() => {
                                        const receiverId = form.getFieldValue('receiverDepartmentId');
                                        const dept = departments.find(d => d.id === receiverId);
                                        if (dept?.type === 'board' || dept?.type === 'block') {
                                            if (dept.code === 'DEPT_HDQT') return null;
                                            const wfId = form.getFieldValue('workflow');
                                            const wf = workflows.find(w => w.id === wfId);
                                            if (!wf) return null;

                                            const directorRoleId = roles.find(r => r.code === 'ROLE_DIRECTOR')?.id;
                                            const directorOrders = (wf.WorkflowSteps ?? [])
                                                .filter(s => s.assigneeType === 'role' && s.assigneeId === directorRoleId)
                                                .map(s => s.stepOrder);
                                            if (directorOrders.length === 0) return null;
                                            const firstDirectorOrder = Math.min(...directorOrders);

                                            const deptHeadBeforeDirector = (wf.WorkflowSteps ?? []).some(
                                                s => s.assigneeType === 'department_head' && s.stepOrder < firstDirectorOrder,
                                            );
                                            if (deptHeadBeforeDirector) {
                                                return <span style={{ color: '#f59e0b', fontSize: 11 }}>
                                                    ⚠️ Quy trình cần Trưởng phòng trước khi tới bước Lãnh đạo phê duyệt. Vui lòng chọn “Nơi nhận” phù hợp (không chọn Ban lãnh đạo/Khối).
                                                </span>;
                                            }
                                        }
                                        return null;
                                    })()}
                                >
                                    <Select
                                        placeholder="Chọn phòng ban nhận (để trống = theo phòng ban của bạn)"
                                        allowClear
                                        onChange={() => form.validateFields(['receiverDepartmentId'])}
                                    >
                                        {(() => {
                                            // Lọc: Chỉ lấy các 'department' nằm trong Khối của User
                                            const filteredDepts = departments.filter(d => {
                                                // Loại bỏ các cấp độ không phải nơi nhận văn bản (Khối/Lãnh đạo)
                                                if (d.type === 'block' || d.type === 'board') return false;

                                                // Nếu là phòng của chính mình, luôn hiện
                                                if (d.id === (user?.departmentId ? Number(user.departmentId) : -1)) return true;

                                                // Nếu người dùng không thuộc Khối nào (vd Ban lãnh đạo), hiện tất cả
                                                if (!userBlockId) return true;

                                                // Nếu có Khối, kiểm tra xem phòng ban này có thuộc Khối đó không
                                                let curr: any = d;
                                                let guard = 0;
                                                while (curr && guard < 10) {
                                                    guard++;
                                                    if (curr.id === userBlockId || curr.parentId === userBlockId) return true;
                                                    const parent = departments.find(x => x.id === curr.parentId);
                                                    if (!parent) break;
                                                    curr = parent;
                                                }
                                                return false;
                                            });

                                            // Fallback: Nếu lọc xong không có gì (lỗi dữ liệu), hiện tất cả các phòng ko phải block/board
                                            const finalDepts = filteredDepts.length > 0 ? filteredDepts : departments.filter(d => d.type !== 'block' && d.type !== 'board');

                                            if (finalDepts.length === 0) return null;

                                            return (
                                                <Select.OptGroup label={userBlockId && filteredDepts.length > 0 ? "Phòng ban trong Khối của bạn" : "Tất cả phòng ban"}>
                                                    {finalDepts.map(d => (
                                                        <Option key={d.id} value={d.id}>
                                                            {d.name}
                                                        </Option>
                                                    ))}
                                                </Select.OptGroup>
                                            );
                                        })()}
                                    </Select>
                                </Form.Item>

                            </div>
                        </div>

                        {/* Step 1: Nội dung — 2 tab (PDF trình ký / Biểu mẫu & HTML) */}
                        <div
                            className="content-card"
                            style={{
                                padding: 24,
                                animation: 'fadeIn 0.3s ease-in-out',
                                display: currentStep === 1 ? 'block' : 'none'
                            }}
                        >
                            <Tabs
                                destroyOnHidden
                                className="doc-create-no-underline-tabs"
                                activeKey={contentTab}
                                onChange={(k) => setContentTab(k as 'pdf' | 'template')}
                                items={[
                                    {
                                        key: 'template',
                                        label: 'Soạn thảo văn bản',
                                        children: (
                                            <div>
                                                <div className="word-like-editor-shell" style={{ minWidth: 0 }}>
                                                    <SectionHeader
                                                        color="#6366f1"
                                                        icon={<InfoCircleOutlined />}
                                                        title="Soạn thảo nội dung văn bản"
                                                        badge="Soạn thảo"
                                                        badgeColor="purple"
                                                        mb={12}
                                                        extra={
                                                            <div className="doc-create-signature-actions">
                                                                <Tooltip title="Vẽ vùng ký trên PDF (giống tab «Tải PDF trình ký»). Nếu chưa có file, bạn tải PDF trong cửa sổ này.">
                                                                    <Button
                                                                        size="small"
                                                                        icon={<SafetyCertificateOutlined />}
                                                                        onClick={openPdfSignatureZoneEditor}
                                                                        className="doc-create-signature-btn"
                                                                    >
                                                                        Chèn vùng ký
                                                                    </Button>
                                                                </Tooltip>
                                                            </div>
                                                        }
                                                    />

                                                    <div className="doc-create-signature-hint">
                                                        Đây là phần soạn thảo theo template. Vùng ký là tọa độ trên PDF — bấm «Chèn vùng ký» để vẽ vùng trên file PDF.
                                                    </div>

                                                    <Form.Item
                                                        name="content"
                                                        style={{ marginBottom: 0 }}
                                                    >
                                                        <ReactQuill
                                                            ref={reactQuillRef}
                                                            className="word-mode"
                                                            theme="snow"
                                                            placeholder="Điền nội dung vào các chỗ trống theo biểu mẫu..."
                                                            style={{
                                                                color: 'var(--gray-800)',
                                                                background: '#fff',
                                                            }}
                                                            modules={quillModules}
                                                        />
                                                    </Form.Item>
                                                </div>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'pdf',
                                        label: 'Tải PDF trình ký',
                                        children: (
                                            <div>
                                                <div ref={uploadRef} className="wizard-upload-wrapper" style={{ marginBottom: 24 }}>
                                                    <SectionHeader
                                                        color="#3b82f6" icon={<PaperClipOutlined />}
                                                        title="Tệp đính kèm (Bắt buộc ít nhất 1 file PDF)"
                                                        badge="Tối đa 10" badgeColor="blue" mb={12}
                                                        extra={fileList.length > 0 && (
                                                            <Space size="small">
                                                                {fileList.length > 0 && fileList.length < 10 && (
                                                                    <Button
                                                                        type="link"
                                                                        size="small"
                                                                        icon={<PlusOutlined />}
                                                                        style={{ padding: 0, height: 'auto', fontSize: 12, fontWeight: 600 }}
                                                                        onClick={() => {
                                                                            const input = document.querySelector('.wizard-upload-wrapper input[type="file"]') as HTMLInputElement;
                                                                            if (input) input.click();
                                                                        }}
                                                                    >
                                                                        Thêm tệp
                                                                    </Button>
                                                                )}
                                                                {fileList.length > 0 && (
                                                                    <Button
                                                                        type="link"
                                                                        size="small"
                                                                        icon={<EditOutlined />}
                                                                        style={{ padding: 0, height: 'auto', fontSize: 12, fontWeight: 600, color: '#52c41a' }}
                                                                        onClick={() => {
                                                                            const firstPdfFile = fileList.find(f => f.name?.toLowerCase().endsWith('.pdf'));
                                                                            if (firstPdfFile?.originFileObj) {
                                                                                openZoneEditorWithPdfFile(firstPdfFile.originFileObj as File, firstPdfFile.name);
                                                                            } else {
                                                                                message.warning('Vui lòng chọn file PDF để vẽ vùng ký');
                                                                            }
                                                                        }}
                                                                    >
                                                                        Vẽ vùng ký
                                                                    </Button>
                                                                )}
                                                            </Space>
                                                        )}
                                                    />
                                                    <Form.Item style={{ marginBottom: 0 }}>
                                                        <div style={{ position: 'relative' }}>
                                                            <Upload.Dragger
                                                                accept={allowedDocAccept}
                                                                maxCount={10}
                                                                multiple
                                                                fileList={fileList}
                                                                onChange={({ fileList }) => {
                                                                    setFileList(fileList.slice(0, 10));
                                                                }}
                                                                beforeUpload={(file, fl) => {
                                                                    const currentCount = fileList.length;
                                                                    const newCount = fl.length;
                                                                    if (currentCount + newCount > 10) {
                                                                        message.error('Bạn chỉ có thể đính kèm tối đa 10 tệp. Một số tệp đã bị chặn.');
                                                                    }
                                                                    const allowedExts = generalSettings?.allowedExts 
                                                                        ? generalSettings.allowedExts.split(',').map((s: string) => s.trim().toLowerCase())
                                                                        : ['.pdf'];
                                                                    const ext = '.' + String(file.name ?? '').split('.').pop()?.toLowerCase();
                                                                    if (ext !== '.pdf' || !allowedExts.includes('.pdf')) {
                                                                        message.error(
                                                                            !allowedExts.includes('.pdf')
                                                                                ? 'Định dạng .pdf không được cấu hình cho phép tải lên trong cài đặt chung của hệ thống'
                                                                                : 'Chỉ chấp nhận tệp trình ký có định dạng .pdf'
                                                                        );
                                                                        return Upload.LIST_IGNORE;
                                                                    }
                                                                    return false;
                                                                }}
                                                                style={{
                                                                    borderRadius: 12,
                                                                    background: '#fcfcfc',
                                                                    border: '1px dashed #d9d9d9',
                                                                }}
                                                            >
                                                                <p className="ant-upload-drag-icon" style={{ fontSize: 24, marginBottom: 8 }}>
                                                                    <PaperClipOutlined style={{ color: 'var(--primary)' }} />
                                                                </p>
                                                                <p className="ant-upload-text" style={{ fontSize: 13, fontWeight: 600 }}>Tải lên file PDF trình ký</p>
                                                                <p className="ant-upload-hint" style={{ fontSize: 11, color: '#94a3b8' }}>
                                                                    Hệ thống yêu cầu ít nhất 1 file .pdf để tiếp tục (Tối đa 10 file, Max 1GB/file)
                                                                </p>
                                                            </Upload.Dragger>
                                                        </div>
                                                    </Form.Item>
                                                </div>
                                            </div>
                                        ),
                                    },
                                ]}
                            />
                        </div>

                        {/* Step 2: Luồng ký */}
                        <div
                            style={{
                                display: currentStep === 2 ? 'grid' : 'none',
                                gridTemplateColumns: isMobile ? '1fr' : '320px 1fr',
                                gap: 20,
                                animation: 'fadeIn 0.3s ease-in-out'
                            }}
                        >
                            <div className="content-card" style={{ padding: 24 }}>
                                <SectionHeader color="#10b981" icon={<ApartmentOutlined />}
                                    title={`Chọn quy trình (${filteredWorkflows.length})`} badge="Bước 3" badgeColor="green" mb={16} />

                                <Form.Item name="workflow"
                                    rules={[{ required: true, message: 'Vui lòng chọn luồng trình ký để tiếp tục' }]} style={{ marginBottom: 0 }}>
                                    <Radio.Group style={{ width: '100%' }} onChange={(e: any) => {
                                        setSelectedWf(e.target.value);
                                        setWorkflowSelectionSource('manual');
                                    }}>
                                        <Spin spinning={loadingOpts} size="small">
                                            <div style={{
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: 10,
                                                maxHeight: '400px',
                                                overflowY: 'auto',
                                                paddingRight: 8
                                            }}>
                                                {filteredWorkflows.length === 0 && !loadingOpts && (
                                                    <div style={{ textAlign: 'center', padding: '20px 0', color: '#94a3b8', fontSize: 13 }}>
                                                        Không có quy trình phù hợp với vai trò của bạn
                                                    </div>
                                                )}
                                                {filteredWorkflows.map((wf, idx) => {
                                                    const color = WORKFLOW_COLORS[idx % WORKFLOW_COLORS.length];
                                                    return (
                                                        <Radio key={wf.id} value={wf.id} style={{
                                                            border: `2px solid ${selectedWf === wf.id ? color : 'var(--border-color)'}`,
                                                            borderRadius: 12, padding: '12px 16px', width: '100%', margin: 0,
                                                            background: selectedWf === wf.id ? `${color}10` : 'transparent',
                                                            transition: 'all .2s'
                                                        }}>
                                                            <div>
                                                                <div style={{ fontWeight: 700, fontSize: 14, color: selectedWf === wf.id ? color : 'var(--gray-800)' }}>
                                                                    {wf.name}
                                                                </div>
                                                                <div style={{ fontSize: 12, color: 'var(--gray-400)', marginTop: 4 }}>
                                                                    {wf.WorkflowSteps.length} bước xử lý
                                                                </div>
                                                            </div>
                                                        </Radio>
                                                    );
                                                })}
                                            </div>
                                        </Spin>
                                    </Radio.Group>
                                </Form.Item>
                            </div>

                            <div className="content-card" style={{ padding: 24 }}>
                                <SectionHeader color="var(--primary)" icon={<ApartmentOutlined />}
                                    title="Chi tiết luồng trình ký" badge="Trực quan" badgeColor="blue" mb={24} />

                                {wfData ? (
                                    <div style={{ padding: '0 20px', maxHeight: '400px', overflowY: 'auto' }}>
                                        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
                                            <div style={{
                                                padding: '4px 14px', borderRadius: 999, background: '#10b981', color: '#fff',
                                                fontSize: 11, fontWeight: 800, letterSpacing: 1, boxShadow: '0 2px 8px rgba(16,185,129,.25)'
                                            }}>
                                                ● BẮT ĐẦU
                                            </div>
                                        </div>

                                        {wfData.WorkflowSteps.sort((a, b) => a.stepOrder - b.stepOrder).map((step, idx, arr) => {
                                            const cfg = ACTION_CFG[step.actionType] || ACTION_CFG.review;
                                            const assigneeLabel = getAssigneeLabel(step.assigneeType || '', step.assigneeId, step.id, step.stepOrder);
                                            const subs = step.Assignees ?? [];
                                            const hasSubs = subs.length > 0;
                                            const hasSendBack = !!step.sendBackToStep;
                                            const sendBackTarget = hasSendBack
                                                ? arr.find(s => s.stepOrder === step.sendBackToStep)
                                                : null;

                                            return (
                                                <div key={step.id}>
                                                    <div style={{
                                                        display: 'flex', alignItems: 'center', gap: 12, borderRadius: 14,
                                                        padding: '12px 16px', border: `2px solid ${cfg.border}`, background: cfg.bg,
                                                        marginBottom: 4, transform: 'scale(1)', transition: 'transform 0.2s'
                                                    }}>
                                                        <div style={{
                                                            width: 32, height: 32, borderRadius: 10, background: cfg.color, color: '#fff',
                                                            display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900,
                                                            fontSize: 14, flexShrink: 0, boxShadow: `0 2px 10px ${cfg.color}40`
                                                        }}>
                                                            {step.stepOrder}
                                                        </div>
                                                        <div style={{ flex: 1 }}>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                                                                <span style={{ fontWeight: 800, color: '#0f172a', fontSize: 14 }}>{step.stepName}</span>
                                                                <Tag style={{ color: cfg.color, borderColor: cfg.border, background: '#fff', fontSize: 11 }}>
                                                                    {cfg.icon} {STEP_ACTION_LABEL[step.actionType] ?? step.actionType}
                                                                </Tag>
                                                                {hasSubs && (
                                                                    <Tag icon={<TeamOutlined />} color="processing" style={{ fontSize: 10 }}>
                                                                        {subs.length} người ký
                                                                    </Tag>
                                                                )}
                                                                {hasSendBack && (
                                                                    <Tag icon={<SyncOutlined spin={false} />} color="warning" style={{ fontSize: 10 }}>
                                                                        Gửi lại
                                                                    </Tag>
                                                                )}
                                                            </div>
                                                            <div style={{ display: 'flex', gap: 16, fontSize: 12, color: '#64748b', flexWrap: 'wrap' }}>
                                                                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                                                    <span style={{ fontSize: 13 }}>👤</span> {assigneeLabel}
                                                                </span>
                                                                <span>⏱ {step.deadlineHours ? `${step.deadlineHours} giờ` : 'Không giới hạn'}</span>
                                                            </div>

                                                            {/* Sequential signers mini display if exists */}
                                                            {hasSubs && (
                                                                <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px dashed ${cfg.border}`, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                                                    {subs.sort((a, b) => a.signOrder - b.signOrder).map((sa, si) => (
                                                                        <Tag key={si} style={{ fontSize: 10, margin: 0, padding: '0 4px', background: '#fff' }}>
                                                                            {sa.signOrder}. {getAssigneeLabel(sa.assigneeType || '', sa.assigneeId, step.id, step.stepOrder)}
                                                                        </Tag>
                                                                    ))}
                                                                </div>
                                                            )}

                                                            {/* Send back target mini info */}
                                                            {hasSendBack && sendBackTarget && (
                                                                <div style={{ marginTop: 4, fontSize: 10, color: '#d97706', fontWeight: 600 }}>
                                                                    ↩ Có thể gửi lại → Bước {sendBackTarget.stepOrder}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Inline Leader Picker: hiển thị ngay dưới bước tương ứng */}
                                                    {shouldShowLeaderPickerForStep(step) && (
                                                        <div style={{
                                                            marginTop: 10,
                                                            padding: '12px 14px',
                                                            background: '#f8fafc',
                                                            borderRadius: 12,
                                                            border: '1px solid #e2e8f0'
                                                        }}>
                                                            <div style={{
                                                                fontWeight: 700,
                                                                fontSize: 12,
                                                                color: '#475569',
                                                                marginBottom: 8,
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                gap: 8
                                                            }}>
                                                                <TeamOutlined style={{ color: 'var(--primary)' }} />
                                                                Chọn lãnh đạo phê duyệt (bước {step.stepOrder})
                                                            </div>
                                                            {step.assigneeType === 'role' && directorRoleId != null && step.assigneeId === directorRoleId ? (
                                                                (() => {
                                                                    const stepKey = String(step.id);
                                                                    const selectedUid = specificAssignees[stepKey];
                                                                    const tgdUsers = getLeadershipCandidates('tgd');
                                                                    const ptgdUsers = getLeadershipCandidates('ptgd');
                                                                    const blockHeadUsers = getLeadershipCandidates('block_head');

                                                                    // Fallback for displayed name if ID not in options
                                                                    const allCandidates = [...tgdUsers, ...ptgdUsers, ...blockHeadUsers];
                                                                    const missingUser = (selectedUid && !allCandidates.some(u => u.id === selectedUid))
                                                                        ? users.find(u => u.id === selectedUid)
                                                                        : null;

                                                                    return (
                                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                                            <div style={{ fontWeight: 700, fontSize: 12, color: '#64748b', marginTop: -2 }}>
                                                                                Chọn lãnh đạo (TGD / PTGD / Trưởng khối)
                                                                            </div>

                                                                            <Select
                                                                                placeholder="Chọn lãnh đạo phê duyệt"
                                                                                style={{ width: '100%' }}
                                                                                onChange={(val) => setSpecificAssignees(prev => ({ ...prev, [stepKey]: val }))}
                                                                                value={selectedUid}
                                                                                showSearch
                                                                                optionFilterProp="children"
                                                                            >
                                                                                {missingUser && (
                                                                                    <Select.OptGroup label="Hiện tại (Đã gán)">
                                                                                        <Option key={`ext-${missingUser.id}`} value={missingUser.id}>
                                                                                            {missingUser.fullName}
                                                                                        </Option>
                                                                                    </Select.OptGroup>
                                                                                )}
                                                                                <Select.OptGroup label="Tổng Giám đốc (TGD)">
                                                                                    {tgdUsers.map(u => (
                                                                                        <Option key={`tgd-${u.id}`} value={u.id}>
                                                                                            {u.fullName} - {departments.find(d => d.managerId === u.id && d.code === 'DEPT_TGD')?.name || 'Tổng Giám đốc'}
                                                                                        </Option>
                                                                                    ))}
                                                                                </Select.OptGroup>
                                                                                <Select.OptGroup label="Phó Tổng Giám đốc (PTGD)">
                                                                                    {ptgdUsers.map(u => (
                                                                                        <Option key={`ptgd-${u.id}`} value={u.id}>
                                                                                            {u.fullName} - {departments.find(d => d.managerId === u.id && d.code?.startsWith('DEPT_PTGD'))?.name || 'Phó Tổng Giám đốc'}
                                                                                        </Option>
                                                                                    ))}
                                                                                </Select.OptGroup>
                                                                                <Select.OptGroup label="Trưởng khối">
                                                                                    {blockHeadUsers.map(u => (
                                                                                        <Option key={`block-${u.id}`} value={u.id}>
                                                                                            {u.fullName} - {departments.find(d => d.type === 'block' && d.managerId === u.id)?.name || '—'}
                                                                                        </Option>
                                                                                    ))}
                                                                                </Select.OptGroup>
                                                                            </Select>
                                                                        </div>
                                                                    );
                                                                })()
                                                            ) : step.assigneeType === 'ptgd' ? (
                                                                (() => {
                                                                    const ptgdUsers = getLeadershipCandidates('ptgd');
                                                                    const selectedId = specificAssignees[String(step.id)];
                                                                    const missingUser = (selectedId && !ptgdUsers.some(u => u.id === selectedId))
                                                                        ? users.find(u => u.id === selectedId)
                                                                        : null;
                                                                    return (
                                                                        <Select
                                                                            placeholder="Chọn Phó Tổng Giám đốc (PTGD)"
                                                                            style={{ width: '100%' }}
                                                                            onChange={(val) => setSpecificAssignees(prev => ({ ...prev, [String(step.id)]: val }))}
                                                                            value={selectedId}
                                                                        >
                                                                            {missingUser && (
                                                                                <Option key={`ext-${missingUser.id}`} value={missingUser.id}>
                                                                                    {missingUser.fullName} - {missingUser.Department?.name || '—'} (Đã gán)
                                                                                </Option>
                                                                            )}
                                                                            {ptgdUsers.map(u => (
                                                                                <Option key={`ptgd-${u.id}`} value={u.id}>
                                                                                    {u.fullName} - {u.Department?.name || '—'}
                                                                                </Option>
                                                                            ))}
                                                                        </Select>
                                                                    );
                                                                })()
                                                            ) : step.assigneeType === 'tgd' ? (
                                                                (() => {
                                                                    const tgdUsers = getLeadershipCandidates('tgd');
                                                                    const selectedId = specificAssignees[String(step.id)];
                                                                    const missingUser = (selectedId && !tgdUsers.some(u => u.id === selectedId))
                                                                        ? users.find(u => u.id === selectedId)
                                                                        : null;
                                                                    return (
                                                                        <Select
                                                                            placeholder="Chọn Tổng Giám đốc (TGD)"
                                                                            style={{ width: '100%' }}
                                                                            onChange={(val) => setSpecificAssignees(prev => ({ ...prev, [String(step.id)]: val }))}
                                                                            value={selectedId}
                                                                        >
                                                                            {missingUser && (
                                                                                <Option key={`ext-${missingUser.id}`} value={missingUser.id}>
                                                                                    {missingUser.fullName} - {missingUser.Department?.name || '—'} (Đã gán)
                                                                                </Option>
                                                                            )}
                                                                            {tgdUsers.map(u => (
                                                                                <Option key={`tgd-${u.id}`} value={u.id}>
                                                                                    {u.fullName} - {u.Department?.name || '—'}
                                                                                </Option>
                                                                            ))}
                                                                        </Select>
                                                                    );
                                                                })()
                                                            ) : step.assigneeType === 'block_head' ? (
                                                                (() => {
                                                                    const blockUsers = getLeadershipCandidates('block_head');
                                                                    const selectedId = specificAssignees[String(step.id)];
                                                                    const missingUser = (selectedId && !blockUsers.some(u => u.id === selectedId))
                                                                        ? users.find(u => u.id === selectedId)
                                                                        : null;
                                                                    return (
                                                                        <Select
                                                                            placeholder="Chọn Trưởng khối"
                                                                            style={{ width: '100%' }}
                                                                            onChange={(val) => setSpecificAssignees(prev => ({ ...prev, [String(step.id)]: val }))}
                                                                            value={selectedId}
                                                                        >
                                                                            {missingUser && (
                                                                                <Option key={`ext-${missingUser.id}`} value={missingUser.id}>
                                                                                    {missingUser.fullName} - {missingUser.Department?.name || '—'} (Đã gán)
                                                                                </Option>
                                                                            )}
                                                                            {blockUsers.map(u => (
                                                                                <Option key={`block-${u.id}`} value={u.id}>
                                                                                    {u.fullName} - {departments.find(d => d.type === 'block' && d.managerId === u.id)?.name || '—'}
                                                                                </Option>
                                                                            ))}
                                                                        </Select>
                                                                    );
                                                                })()
                                                            ) : step.actionType === 'publish' ? (
                                                                (() => {
                                                                    const stepKey = String(step.id);
                                                                    const selectedId = specificAssignees[stepKey];

                                                                    // Determine proper candidate group based on configuration
                                                                    let candidates = publisherCandidates;
                                                                    let title = 'Chọn người ban hành (Văn thư / Trưởng phòng / Lãnh đạo)';

                                                                    if (step.assigneeId === directorRoleId) {
                                                                        candidates = directorCandidates;
                                                                        title = 'Chọn lãnh đạo ban hành';
                                                                    } else if (step.assigneeId === managerRoleId) {
                                                                        candidates = managerCandidates;
                                                                        title = 'Chọn trưởng phòng ban hành';
                                                                    } else if (step.assigneeId === secretaryRoleId) {
                                                                        candidates = secretaryCandidates;
                                                                        title = 'Chọn văn thư ban hành';
                                                                    }

                                                                    const missingUser = (selectedId && !candidates.some(u => u.id === selectedId))
                                                                        ? users.find(u => u.id === selectedId)
                                                                        : null;

                                                                    return (
                                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                                            <div style={{ fontWeight: 700, fontSize: 12, color: '#64748b', marginTop: -2 }}>
                                                                                {title}
                                                                            </div>
                                                                            <Select
                                                                                placeholder="Chọn người thực hiện ban hành"
                                                                                style={{ width: '100%' }}
                                                                                onChange={(val) => setSpecificAssignees(prev => ({ ...prev, [stepKey]: val }))}
                                                                                value={selectedId}
                                                                                showSearch
                                                                                optionFilterProp="children"
                                                                            >
                                                                                {missingUser && (
                                                                                    <Option key={`ext-${missingUser.id}`} value={missingUser.id}>
                                                                                        {missingUser.fullName} - {missingUser.Role?.name} ({missingUser.Department?.name || '—'}) (Đã gán)
                                                                                    </Option>
                                                                                )}
                                                                                {candidates.map(u => (
                                                                                    <Option key={`pub-${u.id}`} value={u.id}>
                                                                                        {u.fullName} - {u.Role?.name} ({u.Department?.name || '—'})
                                                                                    </Option>
                                                                                ))}
                                                                            </Select>
                                                                        </div>
                                                                    );
                                                                })()
                                                            ) : (
                                                                <div style={{ color: '#94a3b8', fontSize: 12 }}>—</div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {/* Same-person conflict warning */}
                                                    {(() => {
                                                        if (!shouldShowLeaderPickerForStep(step)) return null;
                                                        // Check if this step (sign) conflicts with previous step (approve)
                                                        const prevStep = arr.find(s => s.stepOrder === step.stepOrder - 1);
                                                        if (!prevStep) return null;
                                                        const isApproveStep = ['approve', 'review'].includes(prevStep.actionType);
                                                        const isSignStep = step.actionType === 'sign';
                                                        if (!isApproveStep || !isSignStep) return null;

                                                        const prevUserId = resolveStepAssigneeUserId(prevStep);
                                                        const thisUserId = resolveStepAssigneeUserId(step);
                                                        if (!prevUserId || !thisUserId || prevUserId !== thisUserId) return null;

                                                        const userName = users.find(u => u.id === prevUserId)?.fullName ?? '';
                                                        return (
                                                            <div style={{
                                                                marginTop: 8,
                                                                padding: '8px 12px',
                                                                background: '#fef2f2',
                                                                border: '1px solid #fecaca',
                                                                borderRadius: 8,
                                                                fontSize: 12,
                                                                color: '#dc2626',
                                                                fontWeight: 600,
                                                            }}>
                                                                ⚠️ Bước {prevStep.stepOrder} ({prevStep.stepName}) và Bước {step.stepOrder} ({step.stepName}) đang cùng 1 người: &quot;{userName}&quot;. Vui lòng chọn lãnh đạo khác.
                                                            </div>
                                                        );
                                                    })()}
                                                    {idx < arr.length - 1 && (
                                                        <div style={{ display: 'flex', justifyContent: 'center', padding: '6px 0' }}>
                                                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                                                <div style={{ width: 2, height: 16, background: '#cbd5e1' }} />
                                                                <div style={{ width: 0, height: 0, borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderTop: '8px solid #cbd5e1' }} />
                                                            </div>
                                                        </div>
                                                    )}

                                                    {idx === arr.length - 1 && (
                                                        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
                                                            <div style={{
                                                                padding: '4px 14px', borderRadius: 999, background: '#475569', color: '#fff',
                                                                fontSize: 11, fontWeight: 800, letterSpacing: 1, boxShadow: '0 2px 8px rgba(71,85,105,.25)'
                                                            }}>
                                                                ■ KẾT THÚC
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                        {/* Leader picker được render inline ngay dưới bước tương ứng */}
                                    </div>
                                ) : (
                                    <div style={{ height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16, color: 'var(--gray-400)' }}>
                                        <ApartmentOutlined style={{ fontSize: 48, opacity: 0.3 }} />
                                        <p>Vui lòng chọn quy trình để xem chi tiết</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* ─── Sidebar ───────────────────────────────────── */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

                        {/* Creator info */}
                        <div className="content-card" style={{ padding: 20 }}>
                            <div style={{ fontWeight: 700, color: 'var(--gray-700)', fontSize: 13, marginBottom: 12 }}>
                                <UserOutlined style={{ marginRight: 6, color: '#94a3b8' }} />
                                {'Người tạo văn bản'}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 13 }}>
                                {[
                                    { label: 'Họ và tên:', value: user?.fullName },
                                    { label: 'Phòng ban:', value: user?.departmentName },
                                    { label: 'Chức vụ:', value: user?.positionName },
                                    { label: 'Ngày tạo:', value: new Date().toLocaleDateString('vi-VN') },
                                ].map(item => (
                                    <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                        <span style={{ color: 'var(--gray-400)', flexShrink: 0 }}>{item.label}</span>
                                        <span style={{ fontWeight: 600, color: 'var(--gray-800)', textAlign: 'right' }}>{item.value || '—'}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Tips */}
                        <div className="doc-tips-box" style={{ borderRadius: 12, padding: '16px 18px' }}>
                            <div className="doc-tips-title" style={{ fontWeight: 700, marginBottom: 8, fontSize: 13 }}>{'📌 Lưu ý khi soạn thảo:'}</div>
                            <ul className="doc-tips-list" style={{ margin: 0, paddingLeft: 0, listStyle: 'none', fontSize: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                                <li>• File trình ký dạng PDF đã được chèn ảnh chữ ký nháy.</li>
                                <li>• Nội dung văn bản rõ ràng, súc tích và tuân thủ thể thức của Bateco.</li>
                                <li>• Kiểm tra kỹ lưỡng các Phụ lục, bảng biểu liên quan.</li>
                                <li>• Trường hợp trình ký Hợp đồng kinh tế vượt thẩm quyền Lãnh đạo chi nhánh, người soạn thảo có trách nhiệm trình Ban TGĐ, HĐQT.</li>
                            </ul>
                            {effectiveReceiverAlert && (
                                <div style={{
                                    marginTop: 12,
                                    background: '#fffbeb',
                                    border: '1px solid #f59e0b55',
                                    padding: '10px 12px',
                                    borderRadius: 12,
                                    color: '#b45309',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    lineHeight: 1.35,
                                }}>
                                    {effectiveReceiverAlert}
                                </div>
                            )}
                        </div>
                    </div>

                </div>
            </Form>

            {/* ─── Sticky Footer ───────────────────────────────────────── */}
            <div className="wizard-footer-sticky">
                <div>
                    <Button
                        size="middle"
                        icon={<LeftOutlined />}
                        disabled={currentStep === 0}
                        onClick={() => setCurrentStep(currentStep - 1)}
                        block={isMobile}
                        style={{ borderRadius: 6, fontSize: 13 }}
                    >
                        Quay lại
                    </Button>
                </div>
                <div style={{ display: 'flex', gap: 8, width: isMobile ? '100%' : 'auto' }}>
                    <Button
                        size="middle"
                        icon={<SaveOutlined />}
                        loading={saving}
                        onClick={handleSaveDraft}
                        block={isMobile}
                        style={{ borderRadius: 6, fontSize: 13 }}
                    >
                        {'Lưu nháp'}
                    </Button>
                    {currentStep < 2 ? (
                        <Button
                            type="primary"
                            size="middle"
                            onClick={async () => {
                                if (currentStep === 0) {
                                    try {
                                        await form.validateFields(['title', 'docType']);
                                        setCurrentStep(1);
                                        scrollToAnchor(uploadRef.current ?? stepTopRef.current);
                                    } catch (e) {
                                        message.error('Vui lòng điền đủ thông tin bắt buộc');
                                    }
                                } else if (currentStep === 1) {
                                    if (contentTab === 'pdf') {
                                        const hasPdf = fileList.some(
                                            (f) =>
                                                f.name?.toLowerCase().endsWith('.pdf') ||
                                                f.fileName?.toLowerCase().endsWith('.pdf'),
                                        );
                                        if (!hasPdf) {
                                            message.warning('Vui lòng tải lên ít nhất 1 file PDF để có thể sang bước chọn luồng ký.');
                                            return;
                                        }
                                    } else {
                                        const htmlContent = getTemplateContentFromEditor();
                                        const plain = stripHtmlToPlain(htmlContent);
                                        if (plain.length === 0) {
                                            messageApi.warning('Vui lòng nhập nội dung soạn thảo văn bản.');
                                            return;
                                        }

                                        // Kiểm tra nếu luồng có bước ký (hoặc chưa chọn luồng) mà chưa chèn vùng ký thì cảnh báo
                                        const currentWorkflowId = form.getFieldValue('workflow');
                                        const wf = workflows.find(w => w.id === Number(currentWorkflowId));
                                        
                                        // Mặc định là CẦN ký trừ khi đã chọn luồng và luồng ĐÓ khẳng định không cần ký.
                                        const signRequired = !wf || (wf.WorkflowSteps && wf.WorkflowSteps.some(s => ['sign', 'initial_sign', 'approve'].includes(s.actionType)));

                                        if (signRequired && !templateZoneDraftId) {
                                            Modal.confirm({
                                                title: 'Lưu ý: Chưa chèn vùng ký',
                                                content: 'Văn bản này có các bước yêu cầu ký/duyệt nhưng bạn chưa thực hiện "Chèn chữ ký" để vẽ vùng ký. Nếu tiếp tục, file PDF sẽ được tạo tự động mà không có vị trí ký. Bạn có chắc chắn muốn tiếp tục?',
                                                okText: 'Tiếp tục',
                                                cancelText: 'Quay lại chèn vùng ký',
                                                centered: true,
                                                onOk: () => {
                                                    setCurrentStep(2);
                                                    scrollToAnchor(stepTopRef.current);
                                                }
                                            });
                                            return;
                                        }
                                    }
                                    setCurrentStep(2);
                                    scrollToAnchor(stepTopRef.current);
                                } else {
                                    setCurrentStep(2);
                                    scrollToAnchor(stepTopRef.current);
                                }
                            }}
                            block={isMobile}
                            style={{ borderRadius: 6, padding: '0 24px', fontWeight: 600 }}
                        >
                            Tiếp theo <RightOutlined />
                        </Button>
                    ) : (
                        <Button
                            type="primary"
                            size="middle"
                            icon={<SendOutlined />}
                            loading={submitting}
                            onClick={handleSubmit}
                            block={isMobile}
                            style={{
                                background: 'var(--primary-gradient)',
                                border: 'none',
                                borderRadius: 6,
                                padding: '0 24px',
                                fontWeight: 700
                            }}
                        >
                            {'Trình ký'}
                        </Button>
                    )}
                </div>
            </div>

            {/* ─── PDF Zone Editor Modal ───────────────────────────────────── */}
            <Modal
                title={selectedAttachmentUrl && selectedFileName ? 'Vẽ vùng ký trên PDF' : 'Tải PDF để vẽ vùng ký'}
                open={zoneEditorOpen}
                onCancel={closeZoneEditorModal}
                width="90vw"
                style={{ top: 20, maxWidth: 1200 }}
                footer={null}
                bodyStyle={
                    selectedAttachmentUrl && selectedFileName
                        ? { 
                            padding: 0, 
                            height: 'calc(100vh - 140px)', 
                            overflowY: 'auto',
                            display: 'flex',
                            flexDirection: 'column'
                        }
                        : { padding: 24 }
                }
            >
                {zoneEditorOpen && (!selectedAttachmentUrl || !selectedFileName) ? (
                    <div>
                        <Upload.Dragger
                            accept=".pdf"
                            multiple={false}
                            maxCount={1}
                            showUploadList={false}
                            beforeUpload={() => false}
                            onChange={({ fileList: fl }) => {
                                const raw = fl[fl.length - 1]?.originFileObj as File | undefined;
                                if (!raw) return;
                                if (attachPdfToSignList(raw)) {
                                    openZoneEditorWithPdfFile(raw, raw.name);
                                    messageApi.success('Đã tải PDF — chuyển sang màn vẽ vùng ký');
                                }
                            }}
                            style={{
                                borderRadius: 12,
                                background: '#fcfcfc',
                                border: '1px dashed #cbd5e1',
                            }}
                        >
                            <p className="ant-upload-drag-icon" style={{ fontSize: 28, marginBottom: 8 }}>
                                <PaperClipOutlined style={{ color: 'var(--primary)' }} />
                            </p>
                            <p style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Kéo thả file PDF vào đây</p>
                            <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>
                                Sau khi tải, màn hình vẽ vùng ký sẽ mở ngay trong cửa sổ này (cùng công cụ với tab «Tải PDF trình ký»).
                            </p>
                        </Upload.Dragger>
                    </div>
                ) : null}
                {selectedAttachmentUrl && selectedFileName ? (
                    <PDFZoneEditor
                        pdfUrl={selectedAttachmentUrl}
                        onSaveZones={async (zones) => {
                            try {
                                if (zoneEditorDocumentId && zoneEditorAttachmentId) {
                                    await documentService.saveAttachmentSignatureZones(
                                        zoneEditorDocumentId,
                                        zoneEditorAttachmentId,
                                        zones,
                                    );
                                    messageApi.success(`✓ Đã lưu ${zones.length} vùng ký`);
                                } else {
                                    setPendingSignatureZones((prev) => ({
                                        ...prev,
                                        [selectedFileName]: zones,
                                    }));
                                    messageApi.success(`✓ Đã lưu ${zones.length} vùng ký (sẽ được upload cùng tệp PDF)`);
                                }
                                closeZoneEditorModal();
                            } catch {
                                messageApi.error('Lỗi khi lưu vùng ký');
                            }
                        }}
                        onClose={closeZoneEditorModal}
                    />
                ) : null}
            </Modal>
        </div>
    );
};

export default DocumentCreatePage;
