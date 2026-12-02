import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { DocumentPage } from './pages/Document';
import { Verify } from './pages/Verify';
import { BulkVerify } from './pages/BulkVerify';
import { ChainInspect } from './pages/ChainInspect';
import { Disclose } from './pages/Disclose';
import { session } from './api';
import './styles.css';

const Private = ({ children }: { children: ReactNode }) =>
  session.token() ? <>{children}</> : <Navigate to="/login" replace />;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/verify/bulk" element={<BulkVerify />} />
        <Route path="/disclose" element={<Disclose />} />
        <Route path="/inspect" element={<ChainInspect />} />
        <Route path="/audit" element={<Navigate to="/inspect" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<Private><Dashboard /></Private>} />
        <Route path="/doc/:id" element={<Private><DocumentPage /></Private>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
