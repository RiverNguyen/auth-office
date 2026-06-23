import React, { useEffect, useMemo, useRef } from 'react';
import { Alert, Modal, Spin } from 'antd';
import type { OnlyOfficeTemplateConfig } from '@/services/onlyOfficeTemplateService';

declare global {
  interface Window {
    DocsAPI?: {
      DocEditor: new (id: string, config: Record<string, unknown>) => { destroyEditor?: () => void };
    };
  }
}

type Props = {
  open: boolean;
  title?: string;
  onlyOffice?: OnlyOfficeTemplateConfig | null;
  onClose: () => void;
};

type FrameProps = {
  onlyOffice?: OnlyOfficeTemplateConfig | null;
  height?: string | number;
  emptyText?: string;
};

function loadOnlyOfficeScript(documentServerUrl: string) {
  const src = `${documentServerUrl.replace(/\/+$/, '')}/web-apps/apps/api/documents/api.js`;
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
  if (existing) {
    return existing.dataset.loaded === '1'
      ? Promise.resolve()
      : new Promise<void>((resolve, reject) => {
          existing.addEventListener('load', () => resolve(), { once: true });
          existing.addEventListener('error', () => reject(new Error('Không tải được ONLYOFFICE API')), { once: true });
        });
  }

  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = '1';
      resolve();
    };
    script.onerror = () => reject(new Error('Không tải được ONLYOFFICE API'));
    document.body.appendChild(script);
  });
}

export const OnlyOfficeEditorModal: React.FC<Props> = ({ open, title, onlyOffice, onClose }) => {
  const editorRef = useRef<{ destroyEditor?: () => void } | null>(null);
  const containerId = useMemo(
    () => `onlyoffice-editor-${Math.random().toString(36).slice(2)}`,
    [],
  );

  useEffect(() => {
    if (!open || !onlyOffice) return;
    let cancelled = false;

    loadOnlyOfficeScript(onlyOffice.documentServerUrl).then(() => {
      if (cancelled || !window.DocsAPI) return;
      editorRef.current?.destroyEditor?.();
      editorRef.current = new window.DocsAPI.DocEditor(containerId, {
        ...onlyOffice.config,
        width: '100%',
        height: '100%',
      });
    });

    return () => {
      cancelled = true;
      editorRef.current?.destroyEditor?.();
      editorRef.current = null;
    };
  }, [containerId, onlyOffice, open]);

  return (
    <Modal
      title={title ?? 'Chỉnh sửa biểu mẫu bằng ONLYOFFICE'}
      open={open}
      onCancel={onClose}
      footer={null}
      width="96vw"
      destroyOnClose
      styles={{ body: { height: '80vh', padding: 0 } }}
    >
      <div id={containerId} style={{ width: '100%', height: '80vh' }} />
    </Modal>
  );
};

export const OnlyOfficeEditorFrame: React.FC<FrameProps> = ({
  onlyOffice,
  height,
  emptyText = 'Tải file .docx để chỉnh sửa bằng ONLYOFFICE.',
}) => {
  const editorRef = useRef<{ destroyEditor?: () => void } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [editorHeight, setEditorHeight] = React.useState(720);
  const containerId = useMemo(
    () => `onlyoffice-editor-${Math.random().toString(36).slice(2)}`,
    [],
  );

  useEffect(() => {
    const updateHeight = () => {
      if (typeof height === 'number') {
        setEditorHeight(height);
        return;
      }
      setEditorHeight(Math.max(700, window.innerHeight - 260));
    };

    updateHeight();
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, [height]);

  useEffect(() => {
    if (!onlyOffice) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    loadOnlyOfficeScript(onlyOffice.documentServerUrl)
      .then(() => {
        if (cancelled) return;
        if (!window.DocsAPI) throw new Error('ONLYOFFICE API chưa sẵn sàng');
        editorRef.current?.destroyEditor?.();
        editorRef.current = new window.DocsAPI.DocEditor(containerId, {
          ...onlyOffice.config,
          width: '100%',
          height: `${editorHeight}px`,
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message ?? 'Không mở được ONLYOFFICE');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      editorRef.current?.destroyEditor?.();
      editorRef.current = null;
    };
  }, [containerId, editorHeight, onlyOffice]);

  if (!onlyOffice) {
    return (
      <div
        style={{
          height: editorHeight,
          border: '1px dashed #cbd5e1',
          borderRadius: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#64748b',
          background: '#f8fafc',
        }}
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div style={{ height: editorHeight, minHeight: 700, position: 'relative' }}>
      <Spin spinning={loading} tip="Đang mở ONLYOFFICE...">
      {error ? <Alert type="error" message={error} style={{ marginBottom: 8 }} /> : null}
        <div
          id={containerId}
          style={{
            width: '100%',
            height: editorHeight,
            minHeight: 700,
            borderRadius: 12,
            overflow: 'hidden',
          }}
        />
      </Spin>
    </div>
  );
};
