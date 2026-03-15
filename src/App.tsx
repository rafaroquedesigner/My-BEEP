/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  Search as SearchIcon, 
  Package, 
  Bell, 
  Settings as SettingsIcon, 
  Home as HomeIcon, 
  ChevronRight as ChevronRightIcon, 
  Calendar, 
  AlertTriangle, 
  Scan, 
  X, 
  Zap, 
  Image as ImageIcon, 
  Keyboard as KeyboardIcon, 
  ArrowLeft, 
  MoreVertical, 
  Camera,
  ChevronLeft as ChevronLeftIcon,
  LogOut as LogOutIcon,
  Plus
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut,
  User,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword
} from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  setDoc,
  doc,
  getDoc,
  serverTimestamp, 
  orderBy,
  Timestamp
} from 'firebase/firestore';
import { format, isPast, isToday, isTomorrow, addDays, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { auth, db } from './firebase';
import { cn } from './lib/utils';

// --- Types ---

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface Product {
  id: string;
  userId: string;
  name: string;
  barcode?: string;
  batchNumber?: string;
  expiryDate: any; // Firestore Timestamp
  imageUrl?: string;
  createdAt: any;
  status: 'active' | 'consumed' | 'expired';
  folderId?: string;
}

interface Folder {
  id: string;
  userId: string;
  name: string;
  color: string;
  createdAt: any;
}

type Screen = 'Home' | 'Inventory' | 'Alerts' | 'Settings' | 'Scanner' | 'Registration' | 'FolderDetail' | 'ProductDetail';

// --- Constants ---

const PRODUCT_IMAGES = {
  milk: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCRc6GZaBgSXNaPdpoNHvb7rF38QzWNbTdsyzAZHj1_e1fMQ7bDXXDBthIh_1lkfNHsDPFLsTTmEVG9qv9Jwctp6dn6HABEzAoVEW5AMsAIrz6BMTcQoU251FeUEEotd3legra1YfpwNVRtlIA63rO6IAckxCjd3rSiE7JjCyjZNRQfcvUMFWRrjTMcLZkwxzYv6V9VyJT_Rk-M2s_dE_yll09MDWH0Gm530L0RWu2P5XnKLVDmL5FfwOz8mGYhcYcQsF8oelgzyQ',
  yogurt: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDeSkSOQqGdG8ntxhCXWTjR9v0AECGyZ7FRGsqGSdQtpcSQMhf7h5I62QEnjv9KG4WuraidvOz-BekXfUjMj5Y0iztxVRdjwP3zAjzCfsmtm_8dlpt74xagSPzGnqX4uH54_pOGVG_dxbFTx9sNh5vncILYV_xrBe1X0t3dmPpCINGFR9yPirSuiI7tsPvrvseKb6zBxoCwtkLe6ya0RUglaHrWAddWZaD7deHXhqTEY4PviMX7Cq_DKTC9zJDTbFVCDtWN-Fk40Q',
  strawberries: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBGIj41Mf9t6Fs3gK-F_fFKKyJYZf7NFc8BsDE9pPdLLBTa1E7L0j3xF7lnOme0lJ2DSkHxM86S4Vb8Vy5ZPb8hbqTwCtR_zWNajrovBBWqWHRHzGV8WfOpL_82LL8Fq5QjMu71rYOMwL42p4r23dc9XUV2rJv7prrHSlNjjYHY0lBFtRFwwTo--pK6wFvKvKkgmus3hK-3K86PVcnWKgVXXPB1QXMmVVW0i0ikPSWgv76RfNLvAd8xpyQBqF-L2RstHjAzPPkPDA',
  almond_milk: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBmaJJPHoyt-aSgnbM6S-Y7118cy4R9pOXu2CSM1VcjaFnwuM2ER_CwkhEAxTWHmETRvLMMpxHzJ0h4xhATKxJSHM7EHRDHYg9dWws3qSgScGJBOygexNww8QlT3SJii49a2KdL_U8Qk-5ooMEZQCBGLmb5RtipQKYiToq5XtD4iyMxFd4xDj17TchIBoF9roKXmNIHjmKt32R68AdBTTZA_GC9JbMz3Fs-mF54iImeNcFrgI-eQbEiiWRxW88I3Jq_dvhAY8kefg',
  scanner_bg: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBiQxJ3zeXN4Kfay3n2aD8nFqbNAfLsH7rTmeSI3bSCuxlfpfPIwOTYPF3QD_xoMa18s0wsNsCBGZSRtDyrQ-79pxE2I_ki_MG4zGxlD2-AujQRotnFLrIzBYobQRotnFLrIzBYobQUR-_byG-V8X8uzhDNQ7gdwNPw8uDy-njvwXc83oK3k0HviKZMlyqBcawqOQxHdewT3llaMPg2Z_9aScroznYnC1Xe3eFhlqXnL4sZ2cYFen96Diw-2e0i5ZTDI7TpvQ48spE9Js30tkj_uM-w'
};

// --- Components ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentScreen, setCurrentScreen] = useState<Screen>('Inventory');
  const [products, setProducts] = useState<Product[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [inventoryTab, setInventoryTab] = useState<'All' | 'Expiring' | 'Expired'>('All');
  const [expiryThreshold, setExpiryThreshold] = useState(3);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // User Settings Listener
  useEffect(() => {
    if (!user) return;
    const userDocRef = doc(db, 'users', user.uid);
    const unsubscribe = onSnapshot(userDocRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.expiryThreshold) {
          setExpiryThreshold(data.expiryThreshold);
        }
      } else {
        // Initialize user doc if it doesn't exist
        setDoc(userDocRef, {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
          expiryThreshold: 3,
          createdAt: serverTimestamp()
        }).catch(err => handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`));
      }
    }, (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`));
    return unsubscribe;
  }, [user]);

  // Folders Listener
  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'folders'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Folder[];
      setFolders(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'folders'));

    return unsubscribe;
  }, [user]);

  const updateThreshold = async (days: number) => {
    if (!user) return;
    try {
      await setDoc(doc(db, 'users', user.uid), { expiryThreshold: days }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  };

  // Products Listener
  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'products'),
      where('userId', '==', user.uid),
      orderBy('expiryDate', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Product[];
      setProducts(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'products'));

    return unsubscribe;
  }, [user]);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error('Login failed:', error);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      if (isRegistering) {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (error: any) {
      console.error('Email Auth error:', error);
      if (error.code === 'auth/user-not-found') {
        setAuthError('Usuário não encontrado. Deseja se cadastrar?');
      } else if (error.code === 'auth/wrong-password') {
        setAuthError('Senha incorreta.');
      } else if (error.code === 'auth/invalid-email') {
        setAuthError('E-mail inválido.');
      } else if (error.code === 'auth/weak-password') {
        setAuthError('A senha deve ter pelo menos 6 caracteres.');
      } else if (error.code === 'auth/email-already-in-use') {
        setAuthError('Este e-mail já está em uso.');
      } else if (error.code === 'auth/operation-not-allowed') {
        setAuthError('O login por e-mail não está ativado no Firebase Console.');
      } else {
        setAuthError('Erro ao entrar. Tente novamente.');
      }
    }
  };

  const handleLogout = () => signOut(auth);

  const deleteProduct = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir este produto?')) return;
    try {
      await setDoc(doc(db, 'products', id), { status: 'consumed' }, { merge: true });
      setCurrentScreen('Inventory');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${id}`);
    }
  };

  const createFolder = async (name: string) => {
    if (!user || !name) return;
    try {
      await addDoc(collection(db, 'folders'), {
        userId: user.uid,
        name,
        color: ['#007bff', '#28a745', '#dc3545', '#ffc107', '#6f42c1'][Math.floor(Math.random() * 5)],
        createdAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'folders');
    }
  };

  const filteredProducts = useMemo(() => {
    const now = new Date();
    if (inventoryTab === 'Expired') {
      return products.filter(p => isPast(p.expiryDate.toDate()) && !isToday(p.expiryDate.toDate()));
    }
    if (inventoryTab === 'Expiring') {
      const thresholdDate = addDays(now, expiryThreshold);
      return products.filter(p => {
        const date = p.expiryDate.toDate();
        return !isPast(date) && date <= thresholdDate;
      });
    }
    return products;
  }, [products, inventoryTab, expiryThreshold]);

  const alertsProducts = useMemo(() => {
    const now = new Date();
    const thresholdDate = addDays(now, expiryThreshold);
    return products.filter(p => {
      const date = p.expiryDate.toDate();
      return !isPast(date) && date <= thresholdDate;
    });
  }, [products, expiryThreshold]);

  const recentProducts = useMemo(() => {
    return [...products]
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      .slice(0, 3);
  }, [products]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-slate-50 p-6">
        <div className="mb-8 flex h-20 w-20 items-center justify-center rounded-3xl bg-primary shadow-xl shadow-primary/20">
          <Package className="h-10 w-10 text-white" />
        </div>
        <h1 className="mb-2 text-3xl font-bold text-slate-900">Meu BEEP</h1>
        <p className="mb-8 max-w-xs text-center text-slate-500">
          Acompanhe seus produtos, reduza o desperdício e economize dinheiro com alertas inteligentes de validade.
        </p>

        <form onSubmit={handleEmailLogin} className="w-full max-w-xs space-y-4 mb-6">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-400 uppercase ml-1">E-mail</label>
            <input 
              type="email" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
              className="w-full rounded-xl border-slate-200 bg-white px-4 py-3 text-sm focus:ring-primary focus:border-primary"
              required
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-400 uppercase ml-1">Senha</label>
            <input 
              type="password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border-slate-200 bg-white px-4 py-3 text-sm focus:ring-primary focus:border-primary"
              required
            />
          </div>
          
          {authError && (
            <p className="text-xs text-red-500 text-center font-medium">{authError}</p>
          )}

          <button
            type="submit"
            className="w-full h-14 bg-primary text-white rounded-xl font-bold tracking-wide shadow-lg shadow-primary/25 transition-all active:scale-[0.98]"
          >
            {isRegistering ? 'CRIAR CONTA' : 'ENTRAR'}
          </button>
        </form>

        <div className="flex items-center gap-4 w-full max-w-xs mb-6">
          <div className="h-px bg-slate-200 flex-1"></div>
          <span className="text-xs font-bold text-slate-400 uppercase">ou</span>
          <div className="h-px bg-slate-200 flex-1"></div>
        </div>

        <button
          onClick={handleLogin}
          className="flex w-full max-w-xs items-center justify-center gap-3 rounded-xl bg-white px-6 py-4 font-semibold text-slate-700 shadow-sm border border-slate-200 transition-all hover:bg-slate-50 active:scale-95"
        >
          <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="h-5 w-5" alt="Google" />
          Entrar com Google
        </button>

        <button 
          onClick={() => {
            setIsRegistering(!isRegistering);
            setAuthError(null);
          }}
          className="mt-8 text-sm font-bold text-primary"
        >
          {isRegistering ? 'Já tem uma conta? Entre aqui' : 'Não tem conta? Cadastre-se'}
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full flex-col bg-slate-50 font-sans text-slate-900 overflow-hidden">
      <AnimatePresence mode="wait">
        {currentScreen === 'Scanner' ? (
          <ScannerScreen key="scanner" onBack={() => setCurrentScreen('Inventory')} onScan={() => setCurrentScreen('Registration')} />
        ) : currentScreen === 'Registration' ? (
          <RegistrationScreen key="registration" onBack={() => setCurrentScreen('Scanner')} onComplete={() => setCurrentScreen('Inventory')} user={user} folders={folders} />
        ) : currentScreen === 'ProductDetail' ? (
          <ProductDetailScreen 
            key="product-detail" 
            product={products.find(p => p.id === selectedProductId)!} 
            onBack={() => setCurrentScreen('Inventory')}
            onDelete={deleteProduct}
          />
        ) : (
          <div className="flex h-full flex-col overflow-hidden">
            {/* Header */}
            <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 py-4">
              <div className="flex items-center justify-between max-w-2xl mx-auto w-full">
                <div className="flex items-center gap-3">
                  {currentScreen === 'FolderDetail' ? (
                    <button onClick={() => setCurrentScreen('Home')} className="p-1 -ml-1 hover:bg-slate-100 rounded-full">
                      <ArrowLeft className="h-5 w-5" />
                    </button>
                  ) : (
                    <Package className="text-primary h-6 w-6" />
                  )}
                  <h1 className="text-xl font-bold tracking-tight">
                    {currentScreen === 'Home' ? 'FreshTrack' : 
                     currentScreen === 'Inventory' ? 'Meus Produtos' : 
                     currentScreen === 'Alerts' ? 'Alertas' : 
                     currentScreen === 'Settings' ? 'Configurações' : 
                     currentScreen === 'FolderDetail' ? folders.find(f => f.id === selectedFolderId)?.name || 'Pasta' :
                     currentScreen === 'ProductDetail' ? 'Detalhes do Produto' :
                     'FreshTrack'}
                  </h1>
                </div>
                <button className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <SearchIcon className="h-5 w-5 text-slate-600" />
                </button>
              </div>
            </header>

            {/* Tabs */}
            {currentScreen === 'Inventory' && (
              <nav className="bg-white border-b border-slate-200 px-4">
                <div className="flex gap-6 max-w-2xl mx-auto">
                  {(['All', 'Expiring', 'Expired'] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setInventoryTab(tab)}
                      className={cn(
                        "flex flex-col items-center pt-4 pb-3 border-b-2 text-sm font-medium transition-all",
                        inventoryTab === tab 
                          ? "border-primary text-primary font-semibold" 
                          : "border-transparent text-slate-500 hover:text-slate-700"
                      )}
                    >
                      {tab === 'All' ? 'Todos os Itens' : tab === 'Expiring' ? 'Vencendo Logo' : 'Vencidos'}
                    </button>
                  ))}
                </div>
              </nav>
            )}

            {/* Content */}
            <main className="flex-1 overflow-y-auto max-w-2xl mx-auto w-full p-4 space-y-6 pb-24">
              {currentScreen === 'Home' && (
                <div className="space-y-8">
                  {/* Summary Stats */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Total de Itens</p>
                      <p className="text-3xl font-bold text-slate-900">{products.length}</p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Vencendo Logo</p>
                      <p className="text-3xl font-bold text-amber-500">{alertsProducts.length}</p>
                    </div>
                  </div>

                  {/* Folders Section */}
                  <section>
                    <div className="flex items-center justify-between mb-4 px-1">
                      <h2 className="text-lg font-bold">Pastas de Produtos</h2>
                      <button 
                        onClick={() => {
                          const name = prompt('Digite o nome da pasta:');
                          if (name) createFolder(name);
                        }}
                        className="text-primary text-sm font-bold flex items-center gap-1"
                      >
                        <Plus className="h-4 w-4" />
                        Nova Pasta
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {folders.length === 0 ? (
                        <div className="col-span-2 py-8 text-center bg-white rounded-2xl border border-dashed border-slate-300">
                          <p className="text-sm text-slate-400">Crie pastas para organizar seus itens</p>
                        </div>
                      ) : (
                        folders.map(folder => (
                          <button 
                            key={folder.id}
                            onClick={() => {
                              setSelectedFolderId(folder.id);
                              setCurrentScreen('FolderDetail');
                            }}
                            className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm text-left hover:shadow-md transition-shadow group"
                          >
                            <div className="h-10 w-10 rounded-xl mb-3 flex items-center justify-center" style={{ backgroundColor: `${folder.color}20` }}>
                              <Package className="h-5 w-5" style={{ color: folder.color }} />
                            </div>
                            <h3 className="font-bold text-slate-900 truncate">{folder.name}</h3>
                            <p className="text-xs text-slate-400 mt-1">
                              {products.filter(p => p.folderId === folder.id).length} itens
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </section>

                  {/* Recent/All Products Summary */}
                  <section>
                    <div className="flex items-center justify-between mb-4 px-1">
                      <h2 className="text-lg font-bold">Inventário Atual</h2>
                      <button 
                        onClick={() => setCurrentScreen('Inventory')}
                        className="text-primary text-sm font-bold"
                      >
                        Ver Tudo
                      </button>
                    </div>
                    <div className="space-y-3">
                      {recentProducts.map(product => (
                        <ProductCard 
                          key={product.id} 
                          product={product} 
                          onClick={() => {
                            setSelectedProductId(product.id);
                            setCurrentScreen('ProductDetail');
                          }}
                        />
                      ))}
                      {products.length === 0 && (
                        <div className="py-10 text-center bg-white rounded-2xl border border-slate-200">
                          <p className="text-slate-500">Nenhum produto registrado ainda.</p>
                        </div>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {currentScreen === 'FolderDetail' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between px-1">
                    <p className="text-sm text-slate-500">
                      {products.filter(p => p.folderId === selectedFolderId).length} produtos nesta pasta
                    </p>
                  </div>
                  <div className="space-y-3">
                    {products.filter(p => p.folderId === selectedFolderId).length === 0 ? (
                      <div className="py-20 text-center">
                        <Package className="h-12 w-12 text-slate-200 mx-auto mb-4" />
                        <p className="text-slate-500">Esta pasta está vazia.</p>
                      </div>
                    ) : (
                      products.filter(p => p.folderId === selectedFolderId).map(product => (
                        <ProductCard 
                          key={product.id} 
                          product={product} 
                          onClick={() => {
                            setSelectedProductId(product.id);
                            setCurrentScreen('ProductDetail');
                          }}
                        />
                      ))
                    )}
                  </div>
                </div>
              )}

              {currentScreen === 'Inventory' && (
                <>
                  {filteredProducts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center">
                      <div className="mb-4 rounded-full bg-slate-100 p-6">
                        <Package className="h-10 w-10 text-slate-300" />
                      </div>
                      <p className="text-slate-500">Nenhum produto encontrado nesta categoria.</p>
                      <button 
                        onClick={() => setCurrentScreen('Scanner')}
                        className="mt-4 text-primary font-semibold"
                      >
                        Adicione seu primeiro produto
                      </button>
                    </div>
                  ) : (
                    filteredProducts.map((product) => (
                      <ProductCard 
                        key={product.id} 
                        product={product} 
                        onClick={() => {
                          setSelectedProductId(product.id);
                          setCurrentScreen('ProductDetail');
                        }}
                      />
                    ))
                  )}
                </>
              )}

              {currentScreen === 'Alerts' && (
                <div className="space-y-6">
                  <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
                    <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
                      <SettingsIcon className="h-5 w-5 text-primary" />
                      Configurações de Alerta
                    </h2>
                    <p className="text-sm text-slate-500 mb-4">
                      Escolha quantos dias antes do vencimento você deseja ser notificado.
                    </p>
                    <div className="flex gap-2">
                      {[3, 5, 10, 15].map((days) => (
                        <button
                          key={days}
                          onClick={() => updateThreshold(days)}
                          className={cn(
                            "flex-1 py-2 rounded-lg text-sm font-bold transition-all border",
                            expiryThreshold === days
                              ? "bg-primary text-white border-primary shadow-md shadow-primary/20"
                              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                          )}
                        >
                          {days} Dias
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h2 className="text-lg font-bold px-1">Alertas Ativos</h2>
                    {alertsProducts.length === 0 ? (
                      <div className="py-10 text-center bg-white rounded-2xl border border-slate-200">
                        <Bell className="mx-auto mb-4 h-12 w-12 text-slate-300" />
                        <p className="text-slate-500">Nenhum alerta ativo no momento.</p>
                      </div>
                    ) : (
                      alertsProducts.map((product) => (
                        <ProductCard 
                          key={product.id} 
                          product={product} 
                          threshold={expiryThreshold} 
                          onClick={() => {
                            setSelectedProductId(product.id);
                            setCurrentScreen('ProductDetail');
                          }}
                        />
                      ))
                    )}
                  </div>
                </div>
              )}

              {currentScreen === 'Settings' && (
                <div className="space-y-6">
                  <div className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200">
                    <div className="flex items-center gap-4 mb-6">
                      <img src={user.photoURL || ''} className="h-12 w-12 rounded-full border border-slate-200" alt="" />
                      <div>
                        <h3 className="font-bold">{user.displayName}</h3>
                        <p className="text-sm text-slate-500">{user.email}</p>
                      </div>
                    </div>
                    <button
                      onClick={handleLogout}
                      className="flex w-full items-center gap-3 rounded-xl bg-red-50 p-3 text-red-600 font-semibold transition-colors hover:bg-red-100"
                    >
                      <LogOutIcon className="h-5 w-5" />
                      Sair
                    </button>
                  </div>
                </div>
              )}
            </main>

            {/* FAB */}
            <button 
              onClick={() => setCurrentScreen('Scanner')}
              className="fixed bottom-24 right-6 h-14 w-14 bg-primary text-white rounded-full shadow-lg shadow-primary/30 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform z-20"
            >
              <Scan className="h-6 w-6" />
            </button>

            {/* Bottom Nav */}
            <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-4 pb-6 pt-2 z-30">
              <div className="max-w-2xl mx-auto flex justify-between items-center">
                <NavButton 
                  active={currentScreen === 'Home'} 
                  onClick={() => setCurrentScreen('Home')} 
                  icon={<HomeIcon className="h-6 w-6" />} 
                  label="Início" 
                />
                <NavButton 
                  active={currentScreen === 'Inventory'} 
                  onClick={() => setCurrentScreen('Inventory')} 
                  icon={<Package className="h-6 w-6" />} 
                  label="Inventário" 
                />
                <NavButton 
                  active={currentScreen === 'Alerts'} 
                  onClick={() => setCurrentScreen('Alerts')} 
                  icon={<Bell className="h-6 w-6" />} 
                  label="Alertas" 
                />
                <NavButton 
                  active={currentScreen === 'Settings'} 
                  onClick={() => setCurrentScreen('Settings')} 
                  icon={<SettingsIcon className="h-6 w-6" />} 
                  label="Configurações" 
                />
              </div>
            </nav>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function NavButton({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "flex flex-1 flex-col items-center gap-1 transition-colors",
        active ? "text-primary" : "text-slate-400"
      )}
    >
      {icon}
      <p className={cn("text-[10px] uppercase tracking-wider", active ? "font-bold" : "font-medium")}>{label}</p>
    </button>
  );
}

function ProductCard({ product, threshold = 3, onClick }: { product: Product, threshold?: number, onClick?: () => void, key?: React.Key }) {
  const expiryDate = product.expiryDate.toDate();
  const isExpired = isPast(expiryDate) && !isToday(expiryDate);
  const isExpiringSoon = !isExpired && expiryDate <= addDays(new Date(), threshold);

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={onClick}
      className={cn(
        "bg-white p-3 rounded-xl border flex items-center gap-4 shadow-sm hover:shadow-md transition-shadow cursor-pointer",
        isExpired ? "border-l-4 border-l-red-500 border-slate-200" : "border-slate-200"
      )}
    >
      <div 
        className="h-16 w-16 rounded-lg bg-slate-100 flex-shrink-0 bg-cover bg-center"
        style={{ backgroundImage: `url(${product.imageUrl || PRODUCT_IMAGES.milk})` }}
      />
      <div className="flex-1 min-w-0">
        <h3 className="font-semibold text-slate-900 truncate">{product.name}</h3>
        <p className="text-xs text-slate-500 font-mono mt-0.5">UPC: {product.barcode || '---'}</p>
        <div className="flex items-center gap-1.5 mt-1">
          {isExpired ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
              <p className="text-sm font-bold text-red-600 uppercase text-[10px] tracking-widest">Vencido {isPast(expiryDate) ? format(expiryDate, 'd MMM', { locale: ptBR }) : 'Ontem'}</p>
            </>
          ) : (
            <>
              <Calendar className={cn("h-3.5 w-3.5", isExpiringSoon ? "text-amber-500" : "text-slate-400")} />
              <p className={cn("text-sm font-medium", isExpiringSoon ? "text-amber-600" : "text-slate-600")}>
                Vence em: {format(expiryDate, 'd MMM, yyyy', { locale: ptBR })}
              </p>
            </>
          )}
        </div>
      </div>
      <button className="text-slate-400 hover:text-primary transition-colors">
        <ChevronRightIcon className="h-5 w-5" />
      </button>
    </motion.div>
  );
}

function ProductDetailScreen({ product, onBack, onDelete }: { product: Product, onBack: () => void, onDelete: (id: string) => void, key?: React.Key }) {
  const expiryDate = product.expiryDate.toDate();
  const isExpired = isPast(expiryDate) && !isToday(expiryDate);
  const isExpiringSoon = !isExpired && expiryDate <= addDays(new Date(), 3);

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="flex h-screen w-full flex-col bg-white overflow-hidden"
    >
      <div className="flex items-center p-4 border-b border-slate-200 sticky top-0 bg-white z-10">
        <button onClick={onBack} className="p-2 hover:bg-slate-100 rounded-full">
          <ArrowLeft className="h-6 w-6" />
        </button>
        <h2 className="text-lg font-bold ml-2 flex-1">Detalhes do Produto</h2>
        <button onClick={() => onDelete(product.id)} className="p-2 hover:bg-red-50 text-red-500 rounded-full transition-colors">
          <LogOutIcon className="h-5 w-5 rotate-180" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center">
        <div 
          className="w-full aspect-square max-w-[300px] rounded-3xl bg-slate-100 shadow-lg mb-8 bg-cover bg-center border-4 border-white"
          style={{ backgroundImage: `url(${product.imageUrl || PRODUCT_IMAGES.milk})` }}
        />

        <div className="w-full max-w-md space-y-8">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-slate-900 mb-1">{product.name}</h1>
            <p className="text-slate-500 text-sm">Status: {isExpired ? 'Vencido' : isExpiringSoon ? 'Vencendo Logo' : 'Ativo'}</p>
          </div>

          <div className="space-y-6">
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
              <div className="flex items-center gap-3 mb-2">
                <Scan className="h-5 w-5 text-primary" />
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Código de Barras</p>
              </div>
              <p className="text-xl font-mono font-bold text-slate-700">{product.barcode || '---'}</p>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
              <div className="flex items-center gap-3 mb-2">
                <Package className="h-5 w-5 text-primary" />
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Número do Lote</p>
              </div>
              <p className="text-lg font-semibold text-slate-700">{product.batchNumber || '---'}</p>
            </div>

            <div className={cn(
              "p-4 rounded-2xl border",
              isExpired ? "bg-red-50 border-red-100" : isExpiringSoon ? "bg-amber-50 border-amber-100" : "bg-emerald-50 border-emerald-100"
            )}>
              <div className="flex items-center gap-3 mb-2">
                <Calendar className={cn("h-5 w-5", isExpired ? "text-red-500" : isExpiringSoon ? "text-amber-500" : "text-emerald-500")} />
                <p className={cn("text-xs font-bold uppercase tracking-widest", isExpired ? "text-red-400" : isExpiringSoon ? "text-amber-400" : "text-emerald-400")}>Data de Validade</p>
              </div>
              <p className={cn("text-xl font-bold", isExpired ? "text-red-600" : isExpiringSoon ? "text-amber-600" : "text-emerald-600")}>
                {format(expiryDate, 'd MMMM, yyyy', { locale: ptBR })}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 border-t border-slate-200">
        <button 
          onClick={onBack}
          className="w-full h-14 bg-slate-900 text-white rounded-xl font-bold tracking-wide shadow-lg shadow-slate-900/20 transition-all active:scale-[0.98]"
        >
          VOLTAR
        </button>
      </div>
    </motion.div>
  );
}

function ScannerScreen({ onBack, onScan }: { onBack: () => void, onScan: () => void, key?: React.Key }) {
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="relative flex h-screen w-full flex-col overflow-hidden bg-slate-900"
    >
      <div className="absolute inset-0 z-0">
        <div className="h-full w-full bg-slate-800 flex items-center justify-center">
          <div className="text-slate-500 flex flex-col items-center gap-4">
            <Camera className="h-12 w-12" />
            <p className="text-sm">A visualização da câmera apareceria aqui</p>
          </div>
        </div>
        <img 
          src={PRODUCT_IMAGES.scanner_bg} 
          alt="" 
          className="h-full w-full object-cover opacity-60" 
          referrerPolicy="no-referrer"
        />
      </div>

      <div className="relative z-10 flex items-center justify-between p-4">
        <button onClick={onBack} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-md">
          <X className="h-5 w-5" />
        </button>
        <h2 className="text-white text-lg font-semibold">Escanear Código de Barras</h2>
        <button className="flex h-10 w-10 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-md">
          <Zap className="h-5 w-5" />
        </button>
      </div>

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center p-6">
        <div className="relative aspect-square w-full max-w-[280px]">
          <div className="absolute inset-0 rounded-xl border-2 border-primary/50 shadow-[0_0_0_1000px_rgba(0,0,0,0.5)]"></div>
          <div className="absolute -top-1 -left-1 h-8 w-8 border-t-4 border-l-4 border-primary rounded-tl-lg"></div>
          <div className="absolute -top-1 -right-1 h-8 w-8 border-t-4 border-r-4 border-primary rounded-tr-lg"></div>
          <div className="absolute -bottom-1 -left-1 h-8 w-8 border-b-4 border-l-4 border-primary rounded-bl-lg"></div>
          <div className="absolute -bottom-1 -right-1 h-8 w-8 border-b-4 border-r-4 border-primary rounded-br-lg"></div>
          <motion.div 
            animate={{ top: ['10%', '90%', '10%'] }}
            transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
            className="absolute left-0 right-0 h-0.5 bg-primary shadow-[0_0_8px_2px_rgba(0,123,255,0.5)]"
          />
        </div>
        <div className="mt-12 text-center">
          <p className="text-white text-base font-medium mb-2">Alinhe o código de barras no quadro</p>
          <p className="text-slate-400 text-sm">A digitalização acontece automaticamente</p>
        </div>
      </div>

      <div className="relative z-10 p-6 pb-12 flex flex-col gap-4 items-center">
        <div className="flex gap-4 w-full max-w-md">
          <button onClick={onScan} className="flex-1 flex h-14 items-center justify-center rounded-xl bg-black/40 text-white backdrop-blur-lg border border-white/10">
            <ImageIcon className="mr-2 h-5 w-5" />
            <span className="font-semibold text-sm">Enviar Imagem</span>
          </button>
          <button onClick={onScan} className="flex-1 flex h-14 items-center justify-center rounded-xl bg-black/40 text-white backdrop-blur-lg border border-white/10">
            <KeyboardIcon className="mr-2 h-5 w-5" />
            <span className="font-semibold text-sm">Digitar Código</span>
          </button>
        </div>
        <button onClick={onBack} className="mt-4 flex min-w-[120px] items-center justify-center rounded-full h-12 px-8 bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition-colors border border-white/5">
          <span className="font-bold tracking-wide">CANCELAR</span>
        </button>
      </div>
    </motion.div>
  );
}

function RegistrationScreen({ onBack, onComplete, user, folders, key }: { onBack: () => void, onComplete: () => void, user: User, folders: Folder[], key?: React.Key }) {
  const [name, setName] = useState('');
  const [batch, setBatch] = useState('');
  const [expiryDate, setExpiryDate] = useState(format(addDays(new Date(), 7), 'yyyy-MM-dd'));
  const [folderId, setFolderId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!name || !expiryDate) return;
    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'products'), {
        userId: user.uid,
        name,
        batchNumber: batch,
        expiryDate: Timestamp.fromDate(new Date(expiryDate)),
        imageUrl: name.toLowerCase().includes('milk') ? PRODUCT_IMAGES.milk : 
                  name.toLowerCase().includes('yogurt') ? PRODUCT_IMAGES.yogurt :
                  name.toLowerCase().includes('straw') ? PRODUCT_IMAGES.strawberries :
                  PRODUCT_IMAGES.almond_milk,
        createdAt: serverTimestamp(),
        status: 'active',
        folderId: folderId || null
      });
      onComplete();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'products');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <motion.div 
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      className="flex h-screen w-full flex-col bg-white"
    >
      <div className="flex items-center p-4 border-b border-slate-200 sticky top-0 bg-white z-10">
        <button onClick={onBack} className="p-2 hover:bg-slate-100 rounded-full">
          <ArrowLeft className="h-6 w-6" />
        </button>
        <h2 className="text-lg font-bold ml-2 flex-1">Registro de Produto</h2>
        <button className="p-2 hover:bg-slate-100 rounded-full">
          <MoreVertical className="h-6 w-6" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        <section>
          <h3 className="text-base font-bold mb-3">Foto do Código de Barras</h3>
          <div className="flex flex-col items-center gap-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10">
            <div className="bg-primary/10 p-4 rounded-full">
              <Scan className="h-10 w-10 text-primary" />
            </div>
            <div className="text-center">
              <p className="text-lg font-bold">Capturar Código de Barras</p>
              <p className="text-sm text-slate-500">Posicione o código de barras dentro do quadro para escanear automaticamente</p>
            </div>
            <button className="flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 text-white font-bold transition-transform active:scale-95">
              <Camera className="h-5 w-5" />
              Tirar Foto
            </button>
          </div>
        </section>

        <section className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-semibold ml-1">Número do Lote</label>
            <input 
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
              className="w-full rounded-lg border-slate-300 bg-white px-3 py-2 text-sm focus:ring-primary focus:border-primary" 
              placeholder="ex: L-12345" 
              type="text"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-semibold ml-1">Nome do Produto</label>
            <input 
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border-slate-300 bg-white px-3 py-2 text-sm focus:ring-primary focus:border-primary" 
              placeholder="ex: Leite Orgânico 1L" 
              type="text"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-semibold ml-1">Data de Validade</label>
            <input 
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full rounded-lg border-slate-300 bg-white px-3 py-2 text-sm focus:ring-primary focus:border-primary" 
              type="date"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-semibold ml-1">Pasta (Opcional)</label>
            <select 
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="w-full rounded-lg border-slate-300 bg-white px-3 py-2 text-sm focus:ring-primary focus:border-primary"
            >
              <option value="">Sem Pasta</option>
              {folders.map(f => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          </div>
        </section>
      </div>

      <div className="p-4 border-t border-slate-200 bg-white">
        <button 
          onClick={handleSubmit}
          disabled={!name || isSubmitting}
          className="w-full h-14 bg-primary text-white rounded-xl font-bold tracking-wide shadow-lg shadow-primary/25 transition-all active:scale-[0.98] disabled:opacity-50"
        >
          {isSubmitting ? 'Registrando...' : 'Registrar Produto'}
        </button>
      </div>
    </motion.div>
  );
}
