import React from 'react';

interface Props {
    title: string;
    description?: string;
}

const PlaceholderPage: React.FC<Props> = ({ title, description }) => (
    <div>
        <div className="page-header">
            <div>
                <h1 className="page-title">{title}</h1>
                {description && <p className="page-subtitle">{description}</p>}
            </div>
        </div>
        <div className="content-card">
            <div className="placeholder-content">
                <span className="placeholder-icon">🚧</span>
                <p className="placeholder-text">Trang này đang được phát triển...</p>
            </div>
        </div>
    </div>
);

export default PlaceholderPage;
