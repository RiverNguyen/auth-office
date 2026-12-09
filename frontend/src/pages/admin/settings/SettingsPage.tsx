import React, { useState, useEffect, useCallback } from 'react';
import { Alert, App, Button, Col, Divider, Form, Image, Input, InputNumber, message, Row, Select, Space, Spin, Switch, Tabs, Upload, Typography, Breadcrumb, Table, Modal, Tag, Tooltip, Popconfirm } from 'antd';
import { CheckCircleOutlined, DeleteOutlined, EditOutlined, LinkOutlined, PlusOutlined, SaveOutlined, SendOutlined, StarFilled, StarOutlined, SyncOutlined, UploadOutlined } from '@ant-design/icons';
import settingsService from '@/services/settingsService';
import apiClient from '@/services/apiClient';
import digitalSignatureAppService, { DigitalSignatureApp } from '@/services/digitalSignatureAppService';
import { useUIStore } from '@/store/uiStore';
import RoleListPage from '../roles/RoleListPage';
import PermissionMatrixPage from '../permissions/PermissionMatrixPage';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import AllowedExtensionsBreakdown from '@/components/AllowedExtensionsBreakdown';
import { DEFAULT_ALLOWED_EXTS_STRING, validateUploadFile } from '@/utils/allowedFileExtensions';

const SettingsPage: React.FC = () => {
    const { notification } = App.useApp();
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;

    const [companyForm] = Form.useForm();
    const [smtpForm] = Form.useForm();
    const [smsForm] = Form.useForm();
    const [generalForm] = Form.useForm();
    const watchedAllowedExts = Form.useWatch('allowedExts', generalForm);
    const [appForm] = Form.useForm();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState<string | null>(null);
    const [logoUrl, setLogoUrl] = useState<string>('');
    const [uploading, setUploading] = useState(false);
    const [branches, setBranches] = useState<{ id: number; name: string; code: string }[]>([]);
    const [branchId, setBranchId] = useState<number | null>(null);

    const [apps, setApps] = useState<DigitalSignatureApp[]>([]);
    const [appLoading, setAppLoading] = useState(false);
    const [appModalVisible, setAppModalVisible] = useState(false);
    const [editingAppId, setEditingAppId] = useState<number | null>(null);
    const [testingAppId, setTestingAppId] = useState<number | null>(null);

    const PROVIDER_REQUIREMENTS: Record<string, {
        displayName: string;
        requireInitApi: boolean;
        requireAuthWhenInit: boolean;
    }> = {
        VNPT_SMARTCA: {
            displayName: 'VNPT SmartCA',
            requireInitApi: true,
            requireAuthWhenInit: true,
        },
        VIETTEL_CA: {
            displayName: 'Viettel-CA',
            requireInitApi: false,
            requireAuthWhenInit: true,
        },
        FPT_CA: {
            displayName: 'FPT-CA',
            requireInitApi: false,
            requireAuthWhenInit: true,
        },
        BKAV_CA: {
            displayName: 'BKAV-CA',
            requireInitApi: false,
            requireAuthWhenInit: true,
        },
        MISA_ESIGN: {
            displayName: 'MISA eSign',
            requireInitApi: false,
            requireAuthWhenInit: true,
        },
    };

    const PROVIDER_PRESETS: Record<string, {
        name: string;
        code: string;
        label: string;
        urlTemplate: string;
        apiConfig: Record<string, unknown>;
    }> = {
        VNPT_SMARTCA: {
            name: 'VNPT SmartCA',
            code: 'VNPT_SMARTCA',
            label: 'VNPT SmartCA',
            urlTemplate: 'vnptsmartca://sign?documentId={documentId}&callback={callbackUrl}',
            apiConfig: {
                clientId: '',
                clientSecret: '',
                apiKey: '',
                apiSecret: '',
                callbackUrlTemplate: 'eoffice-bateco://signature-success?documentId={documentId}&provider={provider}',
                initApiUrl: '',
                initApiMethod: 'POST',
                timeoutMs: 15000,
                initApiHeaders: {
                    'Content-Type': 'application/json',
                    'X-Client-Id': '{clientId}',
                    'X-Client-Secret': '{clientSecret}',
                },
                initApiBody: {
                    documentId: '{documentId}',
                    userId: '{userId}',
                    provider: '{provider}',
                    callbackUrl: '{callbackUrl}',
                },
            },
        },
        VIETTEL_CA: {
            name: 'Viettel CA',
            code: 'VIETTEL_CA',
            label: 'Viettel-CA',
            urlTemplate: 'viettelca://sign?documentId={documentId}&callback={callbackUrl}',
            apiConfig: {
                callbackUrlTemplate: 'eoffice-bateco://signature-success?documentId={documentId}&provider={provider}',
            },
        },
        FPT_CA: {
            name: 'FPT CA',
            code: 'FPT_CA',
            label: 'FPT-CA',
            urlTemplate: 'fptca://sign?documentId={documentId}&callback={callbackUrl}',
            apiConfig: {
                callbackUrlTemplate: 'eoffice-bateco://signature-success?documentId={documentId}&provider={provider}',
            },
        },
        BKAV_CA: {
            name: 'BKAV CA',
            code: 'BKAV_CA',
            label: 'BKAV-CA',
            urlTemplate: 'bkavca://sign?documentId={documentId}&callback={callbackUrl}',
            apiConfig: {
                callbackUrlTemplate: 'eoffice-bateco://signature-success?documentId={documentId}&provider={provider}',
            },
        },
        MISA_ESIGN: {
            name: 'MISA eSign',
            code: 'MISA_ESIGN',
            label: 'MISA eSign',
            urlTemplate: 'misaesign://sign?documentId={documentId}&callback={callbackUrl}',
            apiConfig: {
                callbackUrlTemplate: 'eoffice-bateco://signature-success?documentId={documentId}&provider={provider}',
            },
        },
    };

    const KNOWN_API_KEYS = new Set([
        'callbackUrlTemplate',
        'initApiUrl',
        'initApiMethod',
        'timeoutMs',
        'clientId',
        'clientSecret',
        'apiKey',
        'apiSecret',
        'initApiHeaders',
        'initApiBody',
    ]);

    const DEFAULT_INIT_BODY = {
        documentId: '{documentId}',
        userId: '{userId}',
        provider: '{provider}',
        callbackUrl: '{callbackUrl}',
    };

    const APP_FORM_CONFIG_DEFAULTS = {
        callbackUrlTemplate: 'eoffice-bateco://signature-success?documentId={documentId}&provider={provider}',
        initApiUrl: '',
        initApiMethod: 'POST',
        timeoutMs: 15000,
        authType: 'none',
        clientId: '',
        clientSecret: '',
        apiKey: '',
        apiSecret: '',
        authorization: '',
        initApiHeadersExtraJson: '{}',
        initApiBodyJson: JSON.stringify(DEFAULT_INIT_BODY, null, 2),
        customConfigFields: [],
    };

    const parseJsonObject = (raw: string, fieldLabel: string) => {
        const text = raw.trim();
        if (!text) return {} as Record<string, unknown>;
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error(`${fieldLabel} phải là JSON object`);
        }
        return parsed as Record<string, unknown>;
    };

    const parseLooseValue = (raw: string): unknown => {
        const text = raw.trim();
        if (!text) return '';
        if (/^(true|false|null|-?\d+(\.\d+)?)$/i.test(text)) {
            try {
                return JSON.parse(text.toLowerCase());
            } catch {
                return text;
            }
        }
        if (text.startsWith('{') || text.startsWith('[') || text.startsWith('"')) {
            try {
                return JSON.parse(text);
            } catch {
                return text;
            }
        }
        return text;
    };

    const extractAppConfigToForm = (rawConfig: unknown) => {
        const config = rawConfig && typeof rawConfig === 'object' && !Array.isArray(rawConfig)
            ? (rawConfig as Record<string, unknown>)
            : {};

        const headers = config.initApiHeaders && typeof config.initApiHeaders === 'object' && !Array.isArray(config.initApiHeaders)
            ? (config.initApiHeaders as Record<string, unknown>)
            : {};
        const body = config.initApiBody && typeof config.initApiBody === 'object' && !Array.isArray(config.initApiBody)
            ? (config.initApiBody as Record<string, unknown>)
            : DEFAULT_INIT_BODY;

        const authorization = typeof headers.Authorization === 'string' ? headers.Authorization : '';
        const apiKey = typeof config.apiKey === 'string' ? config.apiKey : '';
        const apiSecret = typeof config.apiSecret === 'string' ? config.apiSecret : '';
        const authType = authorization
            ? 'authorization'
            : (typeof config.clientId === 'string' || typeof config.clientSecret === 'string')
                ? 'client_credentials'
                : apiKey
                    ? 'api_key'
                    : 'none';

        const extraHeaders = Object.fromEntries(
            Object.entries(headers).filter(([k]) => !['Content-Type', 'Authorization', 'X-Client-Id', 'X-Client-Secret', 'X-API-Key', 'X-API-Secret'].includes(k)),
        );

        const customConfigFields = Object.entries(config)
            .filter(([k]) => !KNOWN_API_KEYS.has(k))
            .map(([key, value]) => ({
                key,
                value: typeof value === 'string' ? value : JSON.stringify(value),
            }));

        return {
            callbackUrlTemplate: typeof config.callbackUrlTemplate === 'string'
                ? config.callbackUrlTemplate
                : 'eoffice-bateco://signature-success?documentId={documentId}&provider={provider}',
            initApiUrl: typeof config.initApiUrl === 'string' ? config.initApiUrl : '',
            initApiMethod: typeof config.initApiMethod === 'string' ? config.initApiMethod.toUpperCase() : 'POST',
            timeoutMs: typeof config.timeoutMs === 'number' ? config.timeoutMs : Number(config.timeoutMs ?? 15000),
            authType,
            clientId: typeof config.clientId === 'string' ? config.clientId : '',
            clientSecret: typeof config.clientSecret === 'string' ? config.clientSecret : '',
            apiKey,
            apiSecret,
            authorization,
            initApiHeadersExtraJson: JSON.stringify(extraHeaders, null, 2),
            initApiBodyJson: JSON.stringify(body, null, 2),
            customConfigFields,
        };
    };

    const buildApiConfigFromForm = (values: Record<string, any>) => {
        const initApiUrl = String(values.initApiUrl || '').trim();
        const callbackUrlTemplate = String(values.callbackUrlTemplate || '').trim();
        const initApiMethod = String(values.initApiMethod || 'POST').trim().toUpperCase();
        const timeoutMs = Number(values.timeoutMs || 15000);
        const authType = String(values.authType || 'none');
        const clientId = String(values.clientId || '').trim();
        const clientSecret = String(values.clientSecret || '').trim();
        const apiKey = String(values.apiKey || '').trim();
        const apiSecret = String(values.apiSecret || '').trim();
        const authorization = String(values.authorization || '').trim();

        const initApiHeadersExtra = parseJsonObject(
            String(values.initApiHeadersExtraJson || '{}'),
            'Headers bổ sung',
        );
        const initApiBody = parseJsonObject(
            String(values.initApiBodyJson || JSON.stringify(DEFAULT_INIT_BODY)),
            'Body init API',
        );

        const apiConfig: Record<string, unknown> = {
            callbackUrlTemplate: callbackUrlTemplate || 'eoffice-bateco://signature-success?documentId={documentId}&provider={provider}',
            timeoutMs: Number.isFinite(timeoutMs) ? Math.max(1000, timeoutMs) : 15000,
        };

        if (initApiUrl) {
            apiConfig.initApiUrl = initApiUrl;
            apiConfig.initApiMethod = ['GET', 'POST', 'PUT', 'PATCH'].includes(initApiMethod)
                ? initApiMethod
                : 'POST';
            apiConfig.initApiBody = initApiBody;

            const initApiHeaders: Record<string, unknown> = {
                'Content-Type': 'application/json',
                ...initApiHeadersExtra,
            };

            if (authType === 'authorization' && authorization) {
                initApiHeaders.Authorization = authorization;
            }
            if (authType === 'client_credentials' && clientId && clientSecret) {
                apiConfig.clientId = clientId;
                apiConfig.clientSecret = clientSecret;
                initApiHeaders['X-Client-Id'] = '{clientId}';
                initApiHeaders['X-Client-Secret'] = '{clientSecret}';
            }
            if (authType === 'api_key' && apiKey) {
                apiConfig.apiKey = apiKey;
                if (apiSecret) {
                    apiConfig.apiSecret = apiSecret;
                }
                initApiHeaders['X-API-Key'] = '{apiKey}';
                if (apiSecret) {
                    initApiHeaders['X-API-Secret'] = '{apiSecret}';
                }
            }

            apiConfig.initApiHeaders = initApiHeaders;
        }

        const customFields = Array.isArray(values.customConfigFields)
            ? values.customConfigFields as Array<{ key?: string; value?: string }>
            : [];
        for (const item of customFields) {
            const key = String(item?.key || '').trim();
            if (!key) continue;
            if (KNOWN_API_KEYS.has(key)) continue;
            apiConfig[key] = parseLooseValue(String(item?.value || ''));
        }

        return apiConfig;
    };

    const watchedAppCode = String(Form.useWatch('code', appForm) || '').trim().toUpperCase();
    const watchedProviderRule = PROVIDER_REQUIREMENTS[watchedAppCode];
    const watchedInitApiUrl = String(Form.useWatch('initApiUrl', appForm) || '').trim();
    const watchedAuthType = String(Form.useWatch('authType', appForm) || 'none');

    const validateAppActivation = (values: Record<string, any>, apiConfig: Record<string, unknown>) => {
        const errors: string[] = [];
        const enabled = !!values.isEnabled;
        const isDefault = !!values.isDefault;
        const code = String(values.code || '').trim().toUpperCase();
        const providerRule = PROVIDER_REQUIREMENTS[code];
        const providerName = providerRule?.displayName || code;
        const urlTemplate = String(values.urlTemplate || '').trim();

        if (!enabled) {
            if (isDefault) {
                errors.push('Không thể đặt mặc định khi ứng dụng đang tắt.');
            }
            return errors;
        }

        if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(urlTemplate)) {
            errors.push('URL Template phải là deeplink hợp lệ (ví dụ: vnptsmartca://...).');
        }

        if (!urlTemplate.includes('{documentId}') && !urlTemplate.includes('{tranId}')) {
            errors.push('URL Template cần có biến {documentId} hoặc {tranId}.');
        }

        if (!urlTemplate.includes('{callbackUrl}') && !urlTemplate.includes('{encodedCallbackUrl}')) {
            errors.push('URL Template cần có biến callback ({callbackUrl} hoặc {encodedCallbackUrl}).');
        }

        const initApiUrl = typeof apiConfig.initApiUrl === 'string' ? apiConfig.initApiUrl.trim() : '';
        if (initApiUrl && !/^https?:\/\//i.test(initApiUrl)) {
            errors.push('initApiUrl phải bắt đầu bằng http:// hoặc https://.');
        }

        const clientId = typeof apiConfig.clientId === 'string' ? apiConfig.clientId.trim() : '';
        const clientSecret = typeof apiConfig.clientSecret === 'string' ? apiConfig.clientSecret.trim() : '';
        const apiKey = typeof apiConfig.apiKey === 'string' ? apiConfig.apiKey.trim() : '';
        const initHeaders = apiConfig.initApiHeaders && typeof apiConfig.initApiHeaders === 'object'
            ? (apiConfig.initApiHeaders as Record<string, unknown>)
            : {};
        const authorizationHeader = typeof initHeaders.Authorization === 'string'
            ? initHeaders.Authorization.trim()
            : '';
        const headerApiKey = typeof initHeaders['X-API-Key'] === 'string'
            ? initHeaders['X-API-Key'].trim()
            : (typeof initHeaders['x-api-key'] === 'string' ? initHeaders['x-api-key'].trim() : '');

        const callbackTemplate = typeof apiConfig.callbackUrlTemplate === 'string'
            ? apiConfig.callbackUrlTemplate
            : '';
        if (callbackTemplate) {
            if (!callbackTemplate.includes('{documentId}')) {
                errors.push('callbackUrlTemplate cần chứa biến {documentId}.');
            }
            if (!callbackTemplate.includes('{provider}')) {
                errors.push('callbackUrlTemplate cần chứa biến {provider}.');
            }
        }

        if (providerRule?.requireInitApi && !initApiUrl) {
            errors.push(`${providerName} cần initApiUrl để backend tạo giao dịch trước khi deeplink.`);
        }

        if (
            providerRule?.requireAuthWhenInit &&
            initApiUrl &&
            !(authorizationHeader || (clientId && clientSecret) || apiKey || headerApiKey)
        ) {
            errors.push(`${providerName} cần thông tin xác thực khi dùng initApiUrl: clientId/clientSecret, apiKey hoặc Authorization.`);
        }

        return errors;
    };

    const applyProviderPreset = (code: string) => {
        const preset = PROVIDER_PRESETS[code];
        if (!preset) return;
        const extracted = extractAppConfigToForm(preset.apiConfig);
        appForm.setFieldsValue({
            name: preset.name,
            code: preset.code,
            label: preset.label,
            urlTemplate: preset.urlTemplate,
            ...extracted,
        });
    };

    const { setCompanyLogo } = useUIStore();
    const { Title } = Typography;

    const apiBase = (import.meta as ImportMeta & { env: Record<string, string> }).env.VITE_API_URL || '';
    const uploadBase = apiBase.replace(/\/api\/v1\/?$/i, '').replace(/\/api\/?$/i, '').replace(/\/$/, '');

    const loadApps = useCallback(async (targetBranchId?: number | null) => {
        setAppLoading(true);
        try {
            const list = await digitalSignatureAppService.findAll(targetBranchId ?? undefined);
            setApps(list);
        } catch {
            message.error('Không thể tải danh sách ứng dụng ký số');
        } finally {
            setAppLoading(false);
        }
    }, []);

    const loadSettings = useCallback(async (targetBranchId?: number | null) => {
        setLoading(true);
        try {
            companyForm.resetFields();
            smtpForm.resetFields();
            smsForm.resetFields();
            generalForm.resetFields();

            const [company, smtp, sms, general] = await Promise.all([
                settingsService.getByGroup('company', targetBranchId).catch(() => ({})),
                settingsService.getByGroup('smtp', targetBranchId).catch(() => ({})),
                settingsService.getByGroup('sms', targetBranchId).catch(() => ({})),
                settingsService.getByGroup('general', targetBranchId).catch(() => ({})),
            ]);

            if (Object.keys(company).length > 0) companyForm.setFieldsValue(company);
            if ((company as any)?.logo_url) {
                const url = (company as any).logo_url as string;
                setLogoUrl(url);
                setCompanyLogo(url);
            } else {
                setLogoUrl('');
            }
            if (Object.keys(smtp).length > 0) smtpForm.setFieldsValue(smtp);
            if (Object.keys(sms).length > 0) smsForm.setFieldsValue(sms);

            const g = general as Record<string, any>;
            if (Object.keys(g).length > 0) {
                if (g.sessionTimeout) g.sessionTimeout = Number(g.sessionTimeout);
                if (g.maxFileSize) g.maxFileSize = Number(g.maxFileSize);
                if (g.autoSaveInterval) g.autoSaveInterval = Number(g.autoSaveInterval);
                if (g.minPasswordLength) g.minPasswordLength = Number(g.minPasswordLength);
                if (g.maxLoginAttempts) g.maxLoginAttempts = Number(g.maxLoginAttempts);
                if (g.lockDuration) g.lockDuration = Number(g.lockDuration);
                if (g.passwordPolicy !== undefined) g.passwordPolicy = g.passwordPolicy === 'true' || g.passwordPolicy === true;
                generalForm.setFieldsValue(g);
            }
        } catch {
            message.error('Không thể tải cài đặt');
        } finally {
            setLoading(false);
        }
    }, [companyForm, smtpForm, smsForm, generalForm, setCompanyLogo]);

    useEffect(() => {
        settingsService.getBranches()
            .then((list) => setBranches(Array.isArray(list) ? list : []))
            .catch(() => { /* ignore */ });
    }, []);

    useEffect(() => {
        loadSettings(branchId);
        loadApps(branchId);
    }, [loadSettings, loadApps, branchId]);

    const onSave = async (group: string, form: ReturnType<typeof Form.useForm>[0]) => {
        try {
            const values = await form.validateFields() as Record<string, string | number | boolean | null>;
            setSaving(group);
            await settingsService.updateGroup(group, values, branchId ?? undefined);
            if (group === 'company' && values.logo_url) setCompanyLogo(values.logo_url as string);
            message.success('Đã lưu cài đặt!');
        } catch {
            message.error('Lưu thất bại');
        } finally {
            setSaving(null);
        }
    };

    const onTestSMTP = async () => {
        try {
            const values = await smtpForm.validateFields() as Record<string, string | number | boolean | null>;
            setSaving('smtp-test');
            await settingsService.updateGroup('smtp', values, branchId ?? undefined);
            const to = String(values.fromEmail || values.username || '').trim();
            const res = await settingsService.testSmtp(to, branchId ?? undefined);
            message.success(res.data?.message || 'Đã gửi email test');
        } catch (err: any) {
            message.error(err?.response?.data?.message || 'Gửi email test thất bại');
        } finally {
            setSaving(null);
        }
    };

    const onSaveApp = async () => {
        try {
            const values = await appForm.validateFields();
            let parsedApiConfig: Record<string, unknown>;
            try {
                parsedApiConfig = buildApiConfigFromForm(values);
            } catch (jsonErr: any) {
                message.error(jsonErr?.message || 'Dữ liệu JSON cấu hình không hợp lệ');
                return;
            }

            const normalizedValues = {
                ...values,
                name: String(values.name || '').trim(),
                code: String(values.code || '').trim().toUpperCase(),
                label: String(values.label || '').trim(),
                urlTemplate: String(values.urlTemplate || '').trim(),
            };

            const activationErrors = validateAppActivation(normalizedValues, parsedApiConfig);
            if (activationErrors.length > 0) {
                notification.warning({
                    message: 'Thiếu điều kiện kích hoạt ứng dụng ký số',
                    description: (
                        <ul style={{ margin: 0, paddingLeft: 16 }}>
                            {activationErrors.map((e, idx) => <li key={idx}>{e}</li>)}
                        </ul>
                    ),
                    duration: 6,
                });
                return;
            }

            setSaving('app');
            const payload = {
                name: normalizedValues.name,
                code: normalizedValues.code,
                label: normalizedValues.label,
                urlTemplate: normalizedValues.urlTemplate,
                isEnabled: !!normalizedValues.isEnabled,
                isDefault: !!normalizedValues.isDefault,
                apiConfig: parsedApiConfig,
            };
            if (editingAppId) {
                await digitalSignatureAppService.update(editingAppId, payload);
                message.success('Cập nhật ứng dụng thành công');
            } else {
                await digitalSignatureAppService.create(payload, branchId ?? undefined);
                message.success('Thêm ứng dụng thành công');
            }
            setAppModalVisible(false);
            loadApps(branchId);
        } catch (err: any) {
            message.error(err.response?.data?.message || 'Lưu thất bại');
        } finally {
            setSaving(null);
        }
    };

    const onDeleteApp = async (id: number) => {
        try {
            await digitalSignatureAppService.remove(id);
            message.success('Đã xóa ứng dụng');
            loadApps(branchId);
        } catch {
            message.error('Xóa thất bại');
        }
    };

    const onSetDefaultApp = async (id: number) => {
        try {
            await digitalSignatureAppService.setDefault(id);
            message.success('Đã đặt làm mặc định');
            loadApps(branchId);
        } catch {
            message.error('Thao tác thất bại');
        }
    };

    const onMigrateApps = async () => {
        try {
            setAppLoading(true);
            await digitalSignatureAppService.migrate(branchId ?? undefined);
            notification.success({
                message: 'Chuyển đổi thành công',
                description: 'Đã nhập dữ liệu từ cấu hình cũ sang danh sách ứng dụng mới.',
                placement: 'topRight'
            });
            loadApps(branchId);
        } catch (err: any) {
            notification.error({
                message: 'Chuyển đổi thất bại',
                description: err.response?.data?.message || 'Có lỗi xảy ra khi kết nối server'
            });
        } finally {
            setAppLoading(false);
        }
    };

    const onTestApp = async (id: number) => {
        try {
            setTestingAppId(id);
            const res = await digitalSignatureAppService.testConnection(id);
            if (res?.success) {
                message.success(`Test CA thành công (${res.latencyMs ?? '-'} ms)`);
            } else {
                message.warning(res?.message || 'Provider phản hồi lỗi');
            }
        } catch (err: any) {
            message.error(err?.response?.data?.message || 'Không thể kết nối API CA');
        } finally {
            setTestingAppId(null);
        }
    };

    if (false as boolean) {
        console.log(branches);
        console.log(setBranchId);
    }

    return (
        <div className="settings-container">
            <Spin spinning={loading}>
                <div
                    className="content-card"
                    style={{
                        height: isCompact ? 'auto' : 'calc(100vh - 48px)',
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: isCompact ? 'visible' : 'hidden',
                    }}
                >
                    <div
                        style={{
                            padding: isCompact ? '12px 12px' : '16px 24px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: isCompact ? 'stretch' : 'flex-start',
                            flexDirection: isCompact ? 'column' : 'row',
                            gap: isCompact ? 12 : 0,
                            borderBottom: '1px solid var(--border-light)',
                        }}
                    >
                        <div>
                            <Title level={3} style={{ margin: 0, lineHeight: 1.2 }}>Cài đặt hệ thống</Title>
                            <Breadcrumb
                                items={[
                                    { title: 'Quản trị' },
                                    { title: 'Cài đặt' }
                                ]}
                                style={{ fontSize: 12, marginTop: 4 }}
                            />
                        </div>
                    </div>
                    <Tabs
                        tabPosition={isCompact ? 'top' : 'left'}
                        className="settings-tabs"
                        style={{ flex: 1, minHeight: 0 }}
                        items={[
                            {
                                key: 'company', label: '🏢 Công ty', children: (
                                    <div className="tab-scroll-content">
                                        <h3 style={{ marginBottom: 24, fontWeight: 600 }}>Thông tin cơ bản</h3>
                                        <Form layout="vertical" size="middle" form={companyForm} initialValues={{ name: '', shortName: '', taxId: '', address: '', phone: '', email: '', website: '', logo_text: '' }}>
                                            <Row gutter={32}>
                                                <Col xs={24} md={8}>
                                                    <div style={{ background: 'var(--gray-50)', padding: 24, borderRadius: 'var(--r-md)', border: '1px solid var(--border-light)', textAlign: 'center' }}>
                                                        <Form.Item label="Logo & Nhận diện" name="logo_url">
                                                            <Space direction="vertical" size={16} style={{ width: '100%' }}>
                                                                <div style={{ minHeight: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff', borderRadius: 'var(--r-sm)', border: '1px dashed var(--gray-200)', overflow: 'hidden', padding: 12 }}>
                                                                    {logoUrl ? (
                                                                        <Image
                                                                            src={logoUrl.startsWith('http') ? logoUrl : `${uploadBase}${logoUrl}`}
                                                                            alt="Logo"
                                                                            style={{ maxHeight: 80, maxWidth: '100%', objectFit: 'contain' }}
                                                                            preview={false}
                                                                        />
                                                                    ) : (
                                                                        <span style={{ color: 'var(--gray-400)', fontSize: 12 }}>Chưa có logo</span>
                                                                    )}
                                                                </div>
                                                                <Upload
                                                                    accept=".jpg,.jpeg,.png,.gif,.svg,.webp"
                                                                    maxCount={1}
                                                                    showUploadList={false}
                                                                    customRequest={async ({ file, onSuccess, onError }) => {
                                                                        try {
                                                                            setUploading(true);
                                                                            const uploadFile = file as File;
                                                                            const unsafeErr = await validateUploadFile(uploadFile);
                                                                            if (unsafeErr) {
                                                                                message.error(unsafeErr);
                                                                                onError?.(new Error(unsafeErr));
                                                                                return;
                                                                            }
                                                                            const formData = new FormData();
                                                                            formData.append('file', uploadFile);
                                                                            const res = await apiClient.post('/api/v1/upload/image', formData, {
                                                                                headers: { 'Content-Type': 'multipart/form-data' },
                                                                            });
                                                                            const url = res.data?.data?.url ?? res.data?.url;
                                                                            if (url) {
                                                                                setLogoUrl(url);
                                                                                setCompanyLogo(url);
                                                                                companyForm.setFieldsValue({ logo_url: url });
                                                                                message.success('Đã tải lên logo');
                                                                            }
                                                                            onSuccess?.(res.data);
                                                                        } catch (err: any) {
                                                                            const msg = err?.response?.data?.message;
                                                                            message.error(Array.isArray(msg) ? msg.join(', ') : (msg || 'Upload logo thất bại'));
                                                                            onError?.(err);
                                                                        } finally {
                                                                            setUploading(false);
                                                                        }
                                                                    }}
                                                                >
                                                                    <Button icon={<UploadOutlined />} loading={uploading} block>Tải lên logo</Button>
                                                                </Upload>
                                                            </Space>
                                                        </Form.Item>

                                                        <Form.Item name="logo_text" label="Tên hiển thị logo" tooltip="Dùng thay thế hoặc hiển thị cùng logo ảnh">
                                                            <Input placeholder="Ví dụ: BATECO Group" />
                                                        </Form.Item>
                                                    </div>
                                                </Col>

                                                <Col xs={24} md={16}>
                                                    <Row gutter={16}>
                                                        <Col xs={24} md={16}><Form.Item name="name" label="Tên công ty"><Input /></Form.Item></Col>
                                                        <Col xs={24} md={8}><Form.Item name="shortName" label="Tên viết tắt"><Input /></Form.Item></Col>
                                                    </Row>
                                                    <Row gutter={16}>
                                                        <Col xs={24} md={8}>
                                                            <Form.Item name="taxId" label="Mã số thuế">
                                                                <Input
                                                                    placeholder="Chỉ nhập số"
                                                                    onChange={(e) => {
                                                                        const newVal = e.target.value.replace(/\D/g, '');
                                                                        companyForm.setFieldsValue({ taxId: newVal });
                                                                    }}
                                                                />
                                                            </Form.Item>
                                                        </Col>
                                                        <Col xs={24} md={16}><Form.Item name="address" label="Địa chỉ"><Input /></Form.Item></Col>
                                                    </Row>
                                                    <Row gutter={16}>
                                                        <Col xs={24} md={8}><Form.Item name="phone" label="Điện thoại"><Input /></Form.Item></Col>
                                                        <Col xs={24} md={8}><Form.Item name="email" label="Email"><Input /></Form.Item></Col>
                                                        <Col xs={24} md={8}><Form.Item name="website" label="Website"><Input /></Form.Item></Col>
                                                    </Row>
                                                    <Divider style={{ margin: '12px 0 24px' }} />
                                                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                                        <Button type="primary" size="middle" icon={<SaveOutlined />} loading={saving === 'company'} onClick={() => onSave('company', companyForm)} style={{ width: isCompact ? '100%' : 220 }} block={isCompact}>
                                                            Lưu thông tin công ty
                                                        </Button>
                                                    </div>
                                                </Col>
                                            </Row>
                                        </Form>
                                    </div>
                                )
                            },
                            {
                                key: 'roles', label: '🛡️ Vai trò', children: (
                                    <div className="tab-scroll-content">
                                        <h3 style={{ marginBottom: 24, fontWeight: 600 }}>Quản lý vai trò</h3>
                                        <RoleListPage />
                                    </div>
                                )
                            },
                            {
                                key: 'permissions', label: '🔑 Phân quyền', children: (
                                    <div className="tab-scroll-content">
                                        <h3 style={{ marginBottom: 24, fontWeight: 600 }}>Ma trận phân quyền</h3>
                                        <PermissionMatrixPage editableModules={['workflows', 'documents']} />
                                    </div>
                                )
                            },
                            {
                                key: 'smtp', label: '📧 Email SMTP', children: (
                                    <div className="tab-scroll-content">
                                        <h3 style={{ marginBottom: 24, fontWeight: 600 }}>Cấu hình Email SMTP</h3>
                                        <Form layout="vertical" size="middle" form={smtpForm} initialValues={{ host: '', port: 587, username: '', encryption: 'tls', fromName: '', fromEmail: '' }}>
                                            <Row gutter={24}>
                                                <Col xs={24} md={12}>
                                                    <Row gutter={16}>
                                                        <Col xs={24} md={16}><Form.Item name="host" label="SMTP Host"><Input /></Form.Item></Col>
                                                        <Col xs={24} md={8}><Form.Item name="port" label="Port"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
                                                    </Row>
                                                    <Row gutter={16}>
                                                        <Col xs={24} md={12}><Form.Item name="username" label="Username"><Input /></Form.Item></Col>
                                                        <Col xs={24} md={12}><Form.Item name="password" label="Password"><Input.Password placeholder="••••••••" /></Form.Item></Col>
                                                    </Row>
                                                    <Form.Item name="encryption" label="Mã hóa"><Select options={[{ value: 'tls', label: 'TLS' }, { value: 'ssl', label: 'SSL' }, { value: 'none', label: 'Không' }]} /></Form.Item>
                                                </Col>
                                                <Col xs={24} md={12}>
                                                    <Form.Item name="fromName" label="Tên người gửi"><Input /></Form.Item>
                                                    <Form.Item name="fromEmail" label="Email người gửi"><Input /></Form.Item>
                                                    <div style={{ marginTop: 32 }}>
                                                        <Space size="middle" direction={isCompact ? 'vertical' : 'horizontal'} style={isCompact ? { width: '100%' } : undefined}>
                                                            <Button type="primary" size="middle" icon={<SaveOutlined />} loading={saving === 'smtp'} onClick={() => onSave('smtp', smtpForm)} block={isCompact}>Lưu cấu hình</Button>
                                                            <Button size="middle" icon={<SendOutlined />} loading={saving === 'smtp-test'} onClick={onTestSMTP} block={isCompact}>Gửi email test</Button>
                                                        </Space>
                                                    </div>
                                                </Col>
                                            </Row>
                                        </Form>
                                    </div>
                                )
                            },
                            {
                                key: 'sms', label: '📱 SMS Gateway', children: (
                                    <div className="tab-scroll-content">
                                        <h3 style={{ marginBottom: 24, fontWeight: 600 }}>Cấu hình SMS OTP</h3>
                                        <Form layout="vertical" size="middle" form={smsForm} initialValues={{ provider: '', brandName: '', apiUrl: '' }}>
                                            <Row gutter={24}>
                                                <Col xs={24} md={12}>
                                                    <Form.Item name="provider" label="Nhà cung cấp"><Select options={[{ value: 'esms', label: 'eSMS.vn' }, { value: 'speedsms', label: 'SpeedSMS' }, { value: 'fpt', label: 'FPT SMS' }]} /></Form.Item>
                                                    <Form.Item name="apiUrl" label="API URL"><Input /></Form.Item>
                                                </Col>
                                                <Col xs={24} md={12}>
                                                    <Row gutter={16}>
                                                        <Col xs={24} md={12}><Form.Item name="apiKey" label="API Key"><Input.Password placeholder="Nhập API Key" /></Form.Item></Col>
                                                        <Col xs={24} md={12}><Form.Item name="secretKey" label="Secret Key"><Input.Password placeholder="Nhập Secret Key" /></Form.Item></Col>
                                                    </Row>
                                                    <Form.Item name="brandName" label="Brand Name"><Input /></Form.Item>
                                                    <Button type="primary" size="middle" icon={<SaveOutlined />} loading={saving === 'sms'} onClick={() => onSave('sms', smsForm)} block>Lưu cấu hình SMS</Button>
                                                </Col>
                                            </Row>
                                        </Form>
                                    </div>
                                )
                            },
                            {
                                key: 'ca', label: '🔏 CA Ký số', children: (
                                    <div className="tab-scroll-content">
                                        <h3 style={{ marginBottom: 24, fontWeight: 600 }}>Cấu hình Chứng thư số</h3>
                                        <Alert
                                            type="info"
                                            showIcon
                                            style={{ marginBottom: 16, borderRadius: 10 }}
                                            message="Thiết lập nhanh ứng dụng ký số"
                                            description={
                                                <ul style={{ margin: 0, paddingLeft: 16 }}>
                                                    <li>Tạo ứng dụng ký số và khai báo Deeplink URL template.</li>
                                                    <li>Điền API Config (nếu cần backend gọi init API trước khi deeplink).</li>
                                                    <li>Bấm Test để xác nhận kết nối trước khi đặt mặc định.</li>
                                                    <li>VNPT SmartCA thường bắt buộc init API trước deeplink (cần initApiUrl và thông tin xác thực).</li>
                                                    <li>Viettel/FPT/BKAV/MISA có thể chạy deeplink trực tiếp; nếu tích hợp init API thì cần bổ sung thông tin xác thực như clientId/clientSecret hoặc Authorization.</li>
                                                    <li>Thiết bị dùng app ký số nên đáp ứng Android 6+ hoặc iOS 12+ và không root/jailbreak.</li>
                                                </ul>
                                            }
                                        />
                                        <div className="ca-app-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 10, flexWrap: 'wrap' }}>
                                            <h4 style={{ margin: 0, fontSize: 14 }}>Danh sách ứng dụng ký số (Mobile)</h4>
                                            <Space wrap>
                                                <Tooltip title="Chuyển dữ liệu từ cấu hình cũ sang danh sách mới">
                                                    <Button icon={<SyncOutlined />} onClick={onMigrateApps}>Chuyển dữ liệu cũ</Button>
                                                </Tooltip>
                                                <Button
                                                    type="primary"
                                                    icon={<PlusOutlined />}
                                                    onClick={() => {
                                                        setEditingAppId(null);
                                                        appForm.resetFields();
                                                        appForm.setFieldsValue({
                                                            isEnabled: true,
                                                            isDefault: false,
                                                            ...APP_FORM_CONFIG_DEFAULTS,
                                                        });
                                                        setAppModalVisible(true);
                                                    }}
                                                >
                                                    Thêm ứng dụng
                                                </Button>
                                            </Space>
                                        </div>
                                        <Table
                                            dataSource={apps}
                                            loading={appLoading}
                                            rowKey="id"
                                            size="middle"
                                            pagination={false}
                                            scroll={{ x: 980 }}
                                            columns={[
                                                {
                                                    title: 'Tên / Nhãn', key: 'name', width: 260, render: (_, r) => (
                                                        <Space direction="vertical" size={0}>
                                                            <span style={{ fontWeight: 600 }}>{r.name}</span>
                                                            <span style={{ fontSize: 11, color: 'var(--gray-400)' }}>Nhãn: {r.label}</span>
                                                        </Space>
                                                    )
                                                },
                                                { title: 'Mã (Code)', dataIndex: 'code', key: 'code', width: 170, render: (c) => <Tag color="blue">{c}</Tag> },
                                                {
                                                    title: 'Trạng thái', key: 'status', width: 180, render: (_, r) => (
                                                        <Space>
                                                            {r.isEnabled ? <Tag color="success">Bật</Tag> : <Tag color="default">Tắt</Tag>}
                                                            {r.isDefault && <Tag color="gold" icon={<StarFilled />}>Mặc định</Tag>}
                                                        </Space>
                                                    )
                                                },
                                                {
                                                    title: 'API Config', key: 'api', width: 170, render: (_, r) => (
                                                        <Tooltip title={<pre style={{ margin: 0 }}>{JSON.stringify(r.apiConfig ?? {}, null, 2)}</pre>}>
                                                            <Tag color={r.apiConfig && Object.keys(r.apiConfig).length ? 'purple' : 'default'}>
                                                                {r.apiConfig && Object.keys(r.apiConfig).length ? 'Có cấu hình API' : 'Chưa cấu hình'}
                                                            </Tag>
                                                        </Tooltip>
                                                    )
                                                },
                                                {
                                                    title: 'Thao tác', key: 'actions', align: 'right', width: 280, render: (_, r) => (
                                                        <Space>
                                                            <Button
                                                                size="small"
                                                                type="default"
                                                                icon={<CheckCircleOutlined />}
                                                                loading={testingAppId === r.id}
                                                                onClick={() => onTestApp(r.id)}
                                                            >
                                                                Test
                                                            </Button>
                                                            {!r.isDefault && (
                                                                <Tooltip title="Đặt làm mặc định">
                                                                    <Button size="small" icon={<StarOutlined />} onClick={() => onSetDefaultApp(r.id)} />
                                                                </Tooltip>
                                                            )}
                                                            <Button size="small" icon={<EditOutlined />} onClick={() => {
                                                                setEditingAppId(r.id);
                                                                setAppModalVisible(true);
                                                                appForm.setFieldsValue({
                                                                    ...r,
                                                                    ...APP_FORM_CONFIG_DEFAULTS,
                                                                    ...extractAppConfigToForm(r.apiConfig),
                                                                });
                                                            }} />
                                                            <Popconfirm title="Xóa ứng dụng này?" onConfirm={() => onDeleteApp(r.id)}>
                                                                <Button size="small" danger icon={<DeleteOutlined />} />
                                                            </Popconfirm>
                                                        </Space>
                                                    )
                                                }
                                            ]}
                                        />
                                        <Modal
                                            title={editingAppId ? "Sửa ứng dụng ký số" : "Thêm ứng dụng ký số"}
                                            open={appModalVisible}
                                            onCancel={() => setAppModalVisible(false)}
                                            onOk={onSaveApp}
                                            confirmLoading={saving === 'app'}
                                            width={1080}
                                            style={{ top: 10 }}
                                            styles={{
                                                body: {
                                                    maxHeight: '72vh',
                                                    overflowY: 'auto',
                                                },
                                            }}
                                            forceRender
                                            destroyOnHidden
                                        >
                                            <Form
                                                form={appForm}
                                                layout="vertical"
                                                initialValues={{
                                                    isEnabled: true,
                                                    isDefault: false,
                                                    ...APP_FORM_CONFIG_DEFAULTS,
                                                }}
                                            >
                                                <Row gutter={20}>
                                                    <Col xs={24} lg={12}>
                                                        <Form.Item label="Mẫu nhanh theo nhà cung cấp">
                                                            <Select
                                                                placeholder="Chọn mẫu để điền nhanh"
                                                                options={Object.keys(PROVIDER_PRESETS).map((key) => ({ value: key, label: PROVIDER_PRESETS[key].name }))}
                                                                onChange={applyProviderPreset}
                                                                allowClear
                                                            />
                                                        </Form.Item>
                                                        <Form.Item name="name" label="Tên ứng dụng" rules={[{ required: true }]}><Input placeholder="Ví dụ: VNPT SmartCA" /></Form.Item>
                                                        <Form.Item name="code" label="Mã định danh (Code)" rules={[{ required: true }]}><Input placeholder="Ví dụ: VNPT_SMARTCA" disabled={!!editingAppId} /></Form.Item>
                                                        <Form.Item name="label" label="Nhãn hiển thị trên Mobile" rules={[{ required: true }]}><Input placeholder="Ví dụ: VNPT-CA" /></Form.Item>
                                                        <Row gutter={16}>
                                                            <Col span={12}><Form.Item name="isEnabled" label="Kích hoạt" valuePropName="checked"><Switch /></Form.Item></Col>
                                                            <Col span={12}><Form.Item name="isDefault" label="Mặc định" valuePropName="checked"><Switch /></Form.Item></Col>
                                                        </Row>
                                                        <Alert
                                                            type="success"
                                                            showIcon
                                                            icon={<LinkOutlined />}
                                                            message="Mẹo cấu hình nhanh"
                                                            description='Sau khi lưu ứng dụng, dùng nút "Test" trong bảng để kiểm tra API trước khi ký thật. Với provider mới, có thể thêm field tùy chỉnh ở phần "Field tùy chỉnh".'
                                                            style={{ marginBottom: 12, borderRadius: 8 }}
                                                        />
                                                    </Col>
                                                    <Col xs={24} lg={12}>
                                                        <Form.Item name="urlTemplate" label="URL Template" rules={[{ required: true }]} tooltip={'Dùng {documentId}, {callbackUrl}, {userId}'}><Input.TextArea placeholder="vnptsmartca://sign?documentId={documentId}&callback={callbackUrl}" rows={3} /></Form.Item>
                                                        <Alert
                                                            type={watchedProviderRule?.requireInitApi ? 'warning' : 'info'}
                                                            showIcon
                                                            style={{ marginBottom: 12, borderRadius: 8 }}
                                                            message={watchedProviderRule
                                                                ? `Mẫu kết nối: ${watchedProviderRule.displayName}`
                                                                : 'Mẫu kết nối: Nhà cung cấp khác'}
                                                            description={watchedProviderRule
                                                                ? (watchedProviderRule.requireInitApi
                                                                    ? 'Provider này bắt buộc gọi init API trước khi deeplink.'
                                                                    : 'Provider này có thể deeplink trực tiếp; init API là tùy chọn theo hợp đồng tích hợp.')
                                                                : 'Bạn có thể tự khai báo field và thông số kết nối cho provider riêng.'}
                                                        />
                                                        <Form.Item
                                                            name="callbackUrlTemplate"
                                                            label="Callback URL Template"
                                                            tooltip="Dùng biến {documentId}, {provider}, {userId}"
                                                        >
                                                            <Input placeholder="eoffice-bateco://signature-success?documentId={documentId}&provider={provider}" />
                                                        </Form.Item>
                                                        <Row gutter={12}>
                                                            <Col span={16}>
                                                                <Form.Item name="initApiUrl" label="Init API URL (tùy chọn)">
                                                                    <Input placeholder="https://provider.vn/api/sign/init" />
                                                                </Form.Item>
                                                            </Col>
                                                            <Col span={8}>
                                                                <Form.Item name="initApiMethod" label="Method">
                                                                    <Select options={[
                                                                        { value: 'POST', label: 'POST' },
                                                                        { value: 'GET', label: 'GET' },
                                                                        { value: 'PUT', label: 'PUT' },
                                                                        { value: 'PATCH', label: 'PATCH' },
                                                                    ]} />
                                                                </Form.Item>
                                                            </Col>
                                                        </Row>
                                                        <Row gutter={12}>
                                                            <Col span={12}>
                                                                <Form.Item name="timeoutMs" label="Timeout (ms)">
                                                                    <InputNumber style={{ width: '100%' }} min={1000} max={120000} />
                                                                </Form.Item>
                                                            </Col>
                                                            <Col span={12}>
                                                                <Form.Item name="authType" label="Kiểu xác thực init API">
                                                                    <Select options={[
                                                                        { value: 'none', label: 'Không dùng auth' },
                                                                        { value: 'client_credentials', label: 'Client ID + Secret' },
                                                                        { value: 'api_key', label: 'API Key (+ API Secret)' },
                                                                        { value: 'authorization', label: 'Authorization Header' },
                                                                    ]} />
                                                                </Form.Item>
                                                            </Col>
                                                        </Row>
                                                        {watchedAuthType === 'client_credentials' && (
                                                            <Row gutter={12}>
                                                                <Col span={12}>
                                                                    <Form.Item name="clientId" label="Client ID">
                                                                        <Input placeholder="Nhập clientId" />
                                                                    </Form.Item>
                                                                </Col>
                                                                <Col span={12}>
                                                                    <Form.Item name="clientSecret" label="Client Secret">
                                                                        <Input.Password placeholder="Nhập clientSecret" />
                                                                    </Form.Item>
                                                                </Col>
                                                            </Row>
                                                        )}
                                                        {watchedAuthType === 'authorization' && (
                                                            <Form.Item
                                                                name="authorization"
                                                                label="Authorization Header"
                                                                tooltip='Ví dụ: Bearer xxxxx hoặc Basic xxxxx'
                                                            >
                                                                <Input.Password placeholder="Bearer ..." />
                                                            </Form.Item>
                                                        )}
                                                        {watchedAuthType === 'api_key' && (
                                                            <Row gutter={12}>
                                                                <Col span={12}>
                                                                    <Form.Item name="apiKey" label="API Key">
                                                                        <Input.Password placeholder="Nhập API key" />
                                                                    </Form.Item>
                                                                </Col>
                                                                <Col span={12}>
                                                                    <Form.Item name="apiSecret" label="API Secret (tùy chọn)">
                                                                        <Input.Password placeholder="Nhập API secret nếu có" />
                                                                    </Form.Item>
                                                                </Col>
                                                            </Row>
                                                        )}
                                                        {watchedInitApiUrl && (
                                                            <>
                                                                <Form.Item
                                                                    name="initApiHeadersExtraJson"
                                                                    label="Headers bổ sung (JSON object)"
                                                                    extra='Không cần nhập Content-Type/Authorization/X-Client-Id/X-API-Key nếu đã chọn kiểu auth ở trên.'
                                                                >
                                                                    <Input.TextArea rows={3} placeholder='{"X-Tenant":"abc"}' />
                                                                </Form.Item>
                                                                <Form.Item
                                                                    name="initApiBodyJson"
                                                                    label="Body init API (JSON object)"
                                                                    extra='Hỗ trợ biến: {documentId}, {userId}, {provider}, {callbackUrl}'
                                                                >
                                                                    <Input.TextArea rows={5} />
                                                                </Form.Item>
                                                            </>
                                                        )}
                                                        <Form.List name="customConfigFields">
                                                            {(fields, { add, remove }) => (
                                                                <div style={{ border: '1px solid var(--border-light)', borderRadius: 10, padding: 12 }}>
                                                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                                                                        <strong style={{ fontSize: 13 }}>Field tùy chỉnh cho provider khác</strong>
                                                                        <Button size="small" onClick={() => add()} icon={<PlusOutlined />}>Thêm field</Button>
                                                                    </div>
                                                                    {fields.length === 0 && (
                                                                        <div style={{ fontSize: 12, color: 'var(--gray-500)', marginBottom: 8 }}>
                                                                            Chưa có field tùy chỉnh. Có thể thêm key/value cho phần mềm ký số khác trên thị trường.
                                                                        </div>
                                                                    )}
                                                                    {fields.map((field) => (
                                                                        <Row key={field.key} gutter={8} style={{ marginBottom: 8 }}>
                                                                            <Col span={10}>
                                                                                <Form.Item {...field} name={[field.name, 'key']} rules={[{ required: true, message: 'Nhập key' }]} style={{ marginBottom: 0 }}>
                                                                                    <Input placeholder="vd: tenantCode" />
                                                                                </Form.Item>
                                                                            </Col>
                                                                            <Col span={12}>
                                                                                <Form.Item {...field} name={[field.name, 'value']} rules={[{ required: true, message: 'Nhập value' }]} style={{ marginBottom: 0 }}>
                                                                                    <Input placeholder='vd: {userId} hoặc "abc" hoặc 123' />
                                                                                </Form.Item>
                                                                            </Col>
                                                                            <Col span={2}>
                                                                                <Button danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                                                                            </Col>
                                                                        </Row>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </Form.List>
                                                    </Col>
                                                </Row>
                                            </Form>
                                        </Modal>
                                    </div>
                                )
                            },
                            {
                                key: 'general', label: '⚙️ Chung', children: (
                                    <div className="tab-scroll-content">
                                        <h3 style={{ marginBottom: 24, fontWeight: 600 }}>Cài đặt chung</h3>
                                        <Form layout="vertical" size="middle" form={generalForm} initialValues={{ sessionTimeout: 30, maxFileSize: 1024, allowedExts: DEFAULT_ALLOWED_EXTS_STRING, autoSaveInterval: 30, passwordPolicy: true, minPasswordLength: 8, maxLoginAttempts: 5, lockDuration: 30 }}>
                                            <Row gutter={24}>
                                                <Col xs={24} md={12}>
                                                    <Row gutter={16}>
                                                        <Col xs={24} md={12}><Form.Item name="sessionTimeout" label="Session timeout (phút)"><InputNumber style={{ width: '100%' }} min={5} max={120} /></Form.Item></Col>
                                                        <Col xs={24} md={12}><Form.Item name="maxFileSize" label="Dung lượng tối đa (MB)"><InputNumber style={{ width: '100%' }} min={50} max={2048} /></Form.Item></Col>
                                                    </Row>
                                                    <Form.Item
                                                        name="allowedExts"
                                                        label="Định dạng file cho phép"
                                                        extra="Danh sách phân tách bằng dấu phẩy. Hệ thống tự áp dụng theo từng mục đích bên dưới."
                                                    >
                                                        <Input placeholder={DEFAULT_ALLOWED_EXTS_STRING} />
                                                    </Form.Item>
                                                    <AllowedExtensionsBreakdown value={watchedAllowedExts} />
                                                    <Form.Item name="autoSaveInterval" label="Auto-save bản nháp (giây)"><InputNumber style={{ width: '100%' }} min={10} max={120} /></Form.Item>
                                                </Col>
                                                <Col xs={24} md={12}>
                                                    <div style={{ background: 'var(--gray-50)', padding: 20, borderRadius: 'var(--r-md)', border: '1px solid var(--border-light)', marginBottom: 24 }}>
                                                        <Form.Item name="passwordPolicy" label="Yêu cầu mật khẩu mạnh" valuePropName="checked"><Switch /></Form.Item>
                                                        <Row gutter={12}>
                                                            <Col xs={24} md={8}><Form.Item name="minPasswordLength" label="Độ dài tối thiểu"><InputNumber style={{ width: '100%' }} min={6} max={20} /></Form.Item></Col>
                                                            <Col xs={24} md={8}><Form.Item name="maxLoginAttempts" label="Lần thử tối đa"><InputNumber style={{ width: '100%' }} min={3} max={10} /></Form.Item></Col>
                                                            <Col xs={24} md={8}><Form.Item name="lockDuration" label="Khóa (phút)"><InputNumber style={{ width: '100%' }} min={5} max={60} /></Form.Item></Col>
                                                        </Row>
                                                    </div>
                                                    <Button type="primary" size="middle" icon={<SaveOutlined />} loading={saving === 'general'} onClick={() => onSave('general', generalForm)} block>Lưu cài đặt chung</Button>
                                                </Col>
                                            </Row>
                                        </Form>
                                    </div>
                                )
                            },
                        ]}
                    />
                </div>
            </Spin>

            <style>{`
                .settings-container .ant-tabs-nav {
                    background: var(--gray-50);
                    margin-right: 0 !important;
                    border-right: 1px solid var(--border-light);
                    padding: 12px 0;
                    flex-shrink: 0;
                }
                .settings-container .ant-tabs-tab {
                    padding: 12px 24px !important;
                    margin: 4px 0 !important;
                    border-left: 3px solid transparent;
                    transition: all 0.2s;
                }
                .settings-container .ant-tabs-tab-active {
                    background: #fff;
                    border-left-color: var(--primary);
                }
                .settings-tabs {
                    display: flex !important;
                    flex: 1 !important;
                    min-height: 0 !important;
                }
                .settings-tabs .ant-tabs-content-holder {
                    border-left: none;
                    flex: 1;
                    min-width: 0 !important;
                    overflow: hidden !important;
                }
                .settings-tabs .ant-tabs-content {
                    height: 100%;
                    min-width: 0;
                }
                .settings-tabs .ant-tabs-tabpane {
                    height: 100%;
                    min-width: 0;
                    overflow: hidden;
                }
                .tab-scroll-content {
                    padding: 24px 32px;
                    height: 100%;
                    overflow-y: auto;
                    overflow-x: hidden;
                    box-sizing: border-box;
                }
                .tab-scroll-content .ant-table-wrapper {
                    overflow: visible;
                }
                .header-branch-select {
                    background: #fff;
                    padding: 6px 12px;
                    border-radius: var(--r-full);
                    border: 1px solid var(--border-light);
                    box-shadow: var(--shadow-sm);
                }
                .ca-app-toolbar .ant-btn {
                    height: 34px;
                    border-radius: 10px;
                    font-weight: 500;
                }

                @media (max-width: 1024px) {
                    .settings-container .ant-tabs-nav {
                        border-right: none;
                        border-bottom: 1px solid var(--border-light);
                        padding: 8px 12px;
                        background: #fff;
                    }
                    .settings-container .ant-tabs-nav-wrap {
                        overflow-x: auto;
                        overflow-y: hidden;
                    }
                    .settings-container .ant-tabs-tab {
                        padding: 10px 12px !important;
                        margin: 0 4px 0 0 !important;
                        border-left: none;
                        border-bottom: 2px solid transparent;
                        border-radius: 10px;
                    }
                    .settings-container .ant-tabs-tab-active {
                        border-left-color: transparent;
                        border-bottom-color: var(--primary);
                        background: var(--gray-50);
                    }
                    .tab-scroll-content {
                        padding: 12px;
                        height: auto;
                        overflow: visible;
                    }
                    .header-branch-select {
                        border-radius: 12px;
                        padding: 10px 12px;
                    }
                    .ca-app-toolbar .ant-btn {
                        height: 32px;
                    }
                }
            `}</style>
        </div>
    );
};

export default SettingsPage;
