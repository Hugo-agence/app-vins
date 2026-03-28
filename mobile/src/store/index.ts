// ============================================================
// src/store/index.ts - État global (Zustand)
// ============================================================

import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

// ============================================================
// CLIENT API
// ============================================================

class ApiClient {
  private token: string | null = null;

  setToken(token: string | null) { this.token = token; }

  private async request(path: string, options: RequestInit = {}) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
    };

    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: { ...headers, ...(options.headers as Record<string, string> || {}) },
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Erreur réseau' }));
      throw new Error(error.error || `HTTP ${response.status}`);
    }

    return response.json();
  }

  get = (path: string) => this.request(path);
  post = (path: string, body: any) => this.request(path, { method: 'POST', body: JSON.stringify(body) });
  put = (path: string, body: any) => this.request(path, { method: 'PUT', body: JSON.stringify(body) });
  delete = (path: string) => this.request(path, { method: 'DELETE' });

  async uploadPdf(path: string, file: { uri: string; name: string; type: string }, fields?: Record<string, string>) {
    const formData = new FormData();
    formData.append('pdf', { uri: file.uri, name: file.name, type: file.type } as any);
    if (fields) Object.entries(fields).forEach(([k, v]) => formData.append(k, v));

    const response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}` },
      body: formData,
    });
    return response.json();
  }

  // Envoi d'un message à l'agent IA (texte + fichier optionnel)
  async postAgentMessage(
    message: string,
    file?: { uri: string; name: string; type: string }
  ) {
    const formData = new FormData();
    formData.append('message', message);
    if (file) {
      formData.append('file', { uri: file.uri, name: file.name, type: file.type } as any);
    }

    const response = await fetch(`${API_URL}/api/agent/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}` },
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Erreur réseau' }));
      throw new Error(error.error || `HTTP ${response.status}`);
    }

    return response.json() as Promise<{ response: string; timestamp: string; fileName: string | null }>;
  }
}

export const api = new ApiClient();

// ============================================================
// AUTH STORE
// ============================================================

interface AuthState {
  token: string | null;
  user: any | null;
  profile: any | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  loadSession: () => Promise<void>;
  updateProfile: (data: any) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  user: null,
  profile: null,
  isLoading: true,

  login: async (email, password) => {
    const data = await api.post('/api/auth/login', { email, password });
    const token = data.session.access_token;
    api.setToken(token);
    await AsyncStorage.setItem('auth_token', token);
    const profile = await api.get('/api/auth/profile');
    set({ token, user: data.user, profile });
  },

  logout: async () => {
    await AsyncStorage.removeItem('auth_token');
    api.setToken(null);
    set({ token: null, user: null, profile: null });
  },

  loadSession: async () => {
    try {
      const token = await AsyncStorage.getItem('auth_token');
      if (token) {
        api.setToken(token);
        const profile = await api.get('/api/auth/profile');
        set({ token, profile, isLoading: false });
      } else {
        set({ isLoading: false });
      }
    } catch {
      set({ isLoading: false });
    }
  },

  updateProfile: async (data) => {
    const profile = await api.put('/api/auth/profile', data);
    set({ profile });
  },
}));

// ============================================================
// PRODUCTS STORE
// ============================================================

interface ProductsState {
  products: any[];
  total: number;
  totalPages: number;
  currentPage: number;
  isLoading: boolean;
  filters: {
    search: string;
    region_id: string | null;
    type_id: string | null;
    sort: string;
  };
  regions: any[];
  types: any[];
  favorites: Set<string>;
  suggestions: any[];
  fetchProducts: (page?: number, reset?: boolean) => Promise<void>;
  fetchFilters: () => Promise<void>;
  fetchFavorites: () => Promise<void>;
  fetchSuggestions: () => Promise<void>;
  toggleFavorite: (productId: string) => Promise<void>;
  setFilter: (key: string, value: any) => void;
  resetFilters: () => void;
}

export const useProductsStore = create<ProductsState>((set, get) => ({
  products: [],
  total: 0,
  totalPages: 1,
  currentPage: 1,
  isLoading: false,
  filters: { search: '', region_id: null, type_id: null, sort: 'name' },
  regions: [],
  types: [],
  favorites: new Set(),
  suggestions: [],

  fetchProducts: async (page = 1, reset = false) => {
    const { filters } = get();
    set({ isLoading: true });

    const params = new URLSearchParams({ page: String(page), limit: '20', sort: filters.sort });
    if (filters.search) params.set('search', filters.search);
    if (filters.region_id) params.set('region_id', filters.region_id);
    if (filters.type_id) params.set('type_id', filters.type_id);

    try {
      const data = await api.get(`/api/products?${params}`);
      set(state => ({
        products: reset || page === 1 ? data.products : [...state.products, ...data.products],
        total: data.total,
        totalPages: data.total_pages,
        currentPage: page,
        isLoading: false,
      }));
    } catch { set({ isLoading: false }); }
  },

  fetchFilters: async () => {
    const data = await api.get('/api/filters');
    set({ regions: data.regions, types: data.types });
  },

  fetchFavorites: async () => {
    const data = await api.get('/api/favorites');
    set({ favorites: new Set(data.map((f: any) => f.product_id)) });
  },

  fetchSuggestions: async () => {
    const data = await api.get('/api/products/suggestions/personal');
    set({ suggestions: data });
  },

  toggleFavorite: async (productId) => {
    const { favorites } = get();
    const isFav = favorites.has(productId);

    if (isFav) {
      await api.delete(`/api/favorites/${productId}`);
    } else {
      await api.post(`/api/favorites/${productId}`, {});
    }

    set(state => {
      const newFavs = new Set(state.favorites);
      isFav ? newFavs.delete(productId) : newFavs.add(productId);
      return { favorites: newFavs };
    });
  },

  setFilter: (key, value) => {
    set(state => ({ filters: { ...state.filters, [key]: value } }));
    get().fetchProducts(1, true);
  },

  resetFilters: () => {
    set({ filters: { search: '', region_id: null, type_id: null, sort: 'name' } });
    get().fetchProducts(1, true);
  },
}));

// ============================================================
// ORDERS STORE
// ============================================================

interface CartItem { product: any; quantity: number; }

interface OrdersState {
  orders: any[];
  cart: CartItem[];
  isLoading: boolean;
  fetchOrders: () => Promise<void>;
  addToCart: (product: any, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateCartQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  placeOrder: (delivery: any) => Promise<any>;
  cartTotal: () => number;
  cartCount: () => number;
}

export const useOrdersStore = create<OrdersState>((set, get) => ({
  orders: [],
  cart: [],
  isLoading: false,

  fetchOrders: async () => {
    set({ isLoading: true });
    const data = await api.get('/api/orders');
    set({ orders: data.orders, isLoading: false });
  },

  addToCart: (product, quantity = 1) => {
    set(state => {
      const existing = state.cart.find(i => i.product.id === product.id);
      if (existing) {
        return { cart: state.cart.map(i => i.product.id === product.id ? { ...i, quantity: i.quantity + quantity } : i) };
      }
      return { cart: [...state.cart, { product, quantity }] };
    });
  },

  removeFromCart: (productId) => {
    set(state => ({ cart: state.cart.filter(i => i.product.id !== productId) }));
  },

  updateCartQuantity: (productId, quantity) => {
    if (quantity <= 0) { get().removeFromCart(productId); return; }
    set(state => ({ cart: state.cart.map(i => i.product.id === productId ? { ...i, quantity } : i) }));
  },

  clearCart: () => set({ cart: [] }),

  placeOrder: async (delivery) => {
    const { cart } = get();
    const items = cart.map(i => ({ product_id: i.product.id, quantity: i.quantity }));
    const order = await api.post('/api/orders', { items, ...delivery });
    get().clearCart();
    await get().fetchOrders();
    return order;
  },

  cartTotal: () => {
    return get().cart.reduce((sum, item) => {
      let price = item.product.price_ht;
      if (item.quantity >= 24 && item.product.price_case) price = item.product.price_case;
      else if (item.quantity >= 12 && item.product.price_12bottles) price = item.product.price_12bottles;
      else if (item.quantity >= 6 && item.product.price_6bottles) price = item.product.price_6bottles;
      return sum + price * item.quantity;
    }, 0);
  },

  cartCount: () => get().cart.reduce((sum, i) => sum + i.quantity, 0),
}));

// ============================================================
// NOTIFICATIONS STORE
// ============================================================

interface NotificationsState {
  notifications: any[];
  unreadCount: number;
  fetchNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
}

export const useNotificationsStore = create<NotificationsState>((set) => ({
  notifications: [],
  unreadCount: 0,

  fetchNotifications: async () => {
    const data = await api.get('/api/notifications');
    set({ notifications: data, unreadCount: data.filter((n: any) => !n.is_read).length });
  },

  markAsRead: async (id) => {
    await api.put(`/api/notifications/${id}/read`, {});
    set(state => ({
      notifications: state.notifications.map(n => n.id === id ? { ...n, is_read: true } : n),
      unreadCount: Math.max(0, state.unreadCount - 1),
    }));
  },
}));
