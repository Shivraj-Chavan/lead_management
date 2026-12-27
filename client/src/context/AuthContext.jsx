import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiRequest, STORAGE_KEYS } from '../api/apiClient';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [business, setBusiness] = useState(null);
  const [businesses, setBusinesses] = useState([]);
  const [activeApps, setActiveApps] = useState([]);
  const [teamUsers, setTeamUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchSession = async () => {
    try {
      const res = await apiRequest('/api/v1/auth/me', 'GET');
      if (res.success && res.user) {
        setUser(res.user);
        setBusiness(res.business || null);
        setBusinesses(res.businesses || []);
        setActiveApps(res.activeApps || []);
        if (res.business?.id) {
          localStorage.setItem(STORAGE_KEYS.ACTIVE_BIZ, res.business.id);
        }
        localStorage.setItem(STORAGE_KEYS.ACTIVE_USER, JSON.stringify(res.user));

        // Load team list for assignment dropdowns
        apiRequest('/api/v1/auth/users', 'GET')
          .then((uRes) => setTeamUsers(uRes.users || []))
          .catch(() => {});
      }
    } catch (e) {
      setUser(null);
    }
  };

  useEffect(() => {
    const init = async () => {
      // 1. Check Biz360 Core Platform SSO token in URL
      const urlParams = new URLSearchParams(window.location.search);
      const hashQuery = window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '';
      const hashParams = new URLSearchParams(hashQuery);

      const ssoToken = urlParams.get('token') || hashParams.get('token');
      const ssoBizId = urlParams.get('businessId') || hashParams.get('businessId');

      if (ssoToken) {
        localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, ssoToken);
        if (ssoBizId) {
          localStorage.setItem(STORAGE_KEYS.ACTIVE_BIZ, ssoBizId);
        }
        const cleanUrl = window.location.origin + window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
        await fetchSession();
        setLoading(false);
        return;
      }

      // 2. Existing token in localStorage
      const existingToken = localStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
      if (existingToken) {
        await fetchSession();
      }
      setLoading(false);
    };

    init();

    const handleUnauth = () => {
      setUser(null);
      setBusiness(null);
    };
    window.addEventListener('auth:unauthorized', handleUnauth);
    return () => window.removeEventListener('auth:unauthorized', handleUnauth);
  }, []);

  const login = async (email, password) => {
    const res = await apiRequest('/api/v1/auth/login', 'POST', { email, password });
    localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, res.token);
    if (res.business?.id) localStorage.setItem(STORAGE_KEYS.ACTIVE_BIZ, res.business.id);
    await fetchSession();
    return res;
  };

  const register = async ({ name, email, password, businessName }) => {
    const res = await apiRequest('/api/v1/auth/register', 'POST', { name, email, password, businessName });
    localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, res.token);
    if (res.business?.id) localStorage.setItem(STORAGE_KEYS.ACTIVE_BIZ, res.business.id);
    await fetchSession();
    return res;
  };

  const loginWithGoogle = async (credential) => {
    const res = await apiRequest('/api/v1/auth/google', 'POST', { credential });
    localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, res.token);
    if (res.business?.id) localStorage.setItem(STORAGE_KEYS.ACTIVE_BIZ, res.business.id);
    await fetchSession();
    return res;
  };

  const switchBusiness = async (bizId) => {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_BIZ, bizId);
    await fetchSession();
  };

  const refreshTeam = async () => {
    try {
      const uRes = await apiRequest('/api/v1/auth/users', 'GET');
      setTeamUsers(uRes.users || []);
    } catch (e) {}
  };

  const logout = () => {
    localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_USER);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_BIZ);
    setUser(null);
    setBusiness(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin: Boolean(user?.isAdmin || user?.role === 'ADMIN'),
        business,
        businesses,
        activeApps,
        teamUsers,
        loading,
        login,
        register,
        loginWithGoogle,
        switchBusiness,
        refreshTeam,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
