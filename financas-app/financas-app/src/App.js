import { useState, useRef, useCallback, useEffect } from "react";

const CATEGORIES = [
  { id: "alimentacao", label: "Alimentação", icon: "🍔", color: "#FF6B6B" },
  { id: "transporte", label: "Transporte", icon: "🚗", color: "#4ECDC4" },
  { id: "saude", label: "Saúde", icon: "💊", color: "#45B7D1" },
  { id: "lazer", label: "Lazer", icon: "🎮", color: "#96CEB4" },
  { id: "moradia", label: "Moradia", icon: "🏠", color: "#FFEAA7" },
  { id: "educacao", label: "Educação", icon: "📚", color: "#DDA0DD" },
  { id: "vestuario", label: "Vestuário", icon: "👗", color: "#F0A500" },
  { id: "outros", label: "Outros", icon: "📦", color: "#A8A8A8" },
];

const MONTHS = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];

function formatBRL(value) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

const STORAGE_KEY = "financas_expenses";

function loadExpenses() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch {}
  return [
    { id: 1, desc: "Supermercado Extra", amount: 320.50, category: "alimentacao", date: "2026-05-03", paid: true, installments: 1, currentInstallment: 1 },
    { id: 2, desc: "Uber", amount: 45.00, category: "transporte", date: "2026-05-07", paid: true, installments: 1, currentInstallment: 1 },
    { id: 3, desc: "Netflix", amount: 39.90, category: "lazer", date: "2026-05-10", paid: false, installments: 1, currentInstallment: 1 },
    { id: 4, desc: "Farmácia", amount: 87.30, category: "saude", date: "2026-05-12", paid: true, installments: 1, currentInstallment: 1 },
    { id: 5, desc: "Parcela Notebook", amount: 250.00, category: "educacao", date: "2026-05-15", paid: false, installments: 12, currentInstallment: 3 },
    { id: 6, desc: "Aluguel", amount: 1200.00, category: "moradia", date: "2026-05-05", paid: true, installments: 1, currentInstallment: 1 },
  ];
}

export default function App() {
  const [expenses, setExpenses] = useState(loadExpenses);
  const [view, setView] = useState("dashboard");
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const selectedYear = new Date().getFullYear();
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("financas_apikey") || "");
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [newExpense, setNewExpense] = useState({ desc: "", amount: "", category: "outros", date: new Date().toISOString().split("T")[0], paid: false, installments: 1 });
  const fileRef = useRef();

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses));
  }, [expenses]);

  const saveApiKey = (key) => {
    setApiKey(key);
    localStorage.setItem("financas_apikey", key);
    setShowKeyModal(false);
  };

  const monthExpenses = expenses.filter(e => {
    const d = new Date(e.date);
    return d.getMonth() === selectedMonth && d.getFullYear() === selectedYear;
  });
  const yearExpenses = expenses.filter(e => new Date(e.date).getFullYear() === selectedYear);
  const totalMonth = monthExpenses.reduce((s, e) => s + e.amount, 0);
  const totalYear = yearExpenses.reduce((s, e) => s + e.amount, 0);
  const pendingMonth = monthExpenses.filter(e => !e.paid).reduce((s, e) => s + e.amount, 0);
  const paidMonth = monthExpenses.filter(e => e.paid).reduce((s, e) => s + e.amount, 0);

  const categoryTotals = CATEGORIES.map(cat => ({
    ...cat,
    total: monthExpenses.filter(e => e.category === cat.id).reduce((s, e) => s + e.amount, 0),
  })).filter(c => c.total > 0).sort((a, b) => b.total - a.total);

  const monthlyData = MONTHS.map((m, i) => ({
    month: m,
    total: expenses.filter(e => {
      const d = new Date(e.date);
      return d.getMonth() === i && d.getFullYear() === selectedYear;
    }).reduce((s, e) => s + e.amount, 0),
  }));
  const maxMonthly = Math.max(...monthlyData.map(d => d.total), 1);

  const handleFileUpload = useCallback(async (file) => {
    if (!file) return;
    if (!apiKey) { setShowKeyModal(true); return; }
    setIsScanning(true);
    setScanResult(null);
    try {
      const base64Data = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result.split(",")[1]);
        r.onerror = () => rej(new Error("Falha ao ler arquivo"));
        r.readAsDataURL(file);
      });
      const isPDF = file.type === "application/pdf";
      const contentBlock = isPDF
        ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64Data } }
        : { type: "image", source: { type: "base64", media_type: file.type, data: base64Data } };
      const prompt = `Analise este documento financeiro e extraia TODOS os gastos/transações. Retorne APENAS um JSON válido, sem markdown:\n{\n  "expenses": [\n    {\n      "desc": "descrição",\n      "amount": 99.90,\n      "category": "alimentacao|transporte|saude|lazer|moradia|educacao|vestuario|outros",\n      "date": "YYYY-MM-DD",\n      "paid": true,\n      "installments": 1,\n      "currentInstallment": 1\n    }\n  ],\n  "summary": "resumo do que foi encontrado"\n}\nData de hoje: ${new Date().toISOString().split("T")[0]}`;
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: "claude-opus-4-5",
          max_tokens: 1000,
          messages: [{ role: "user", content: [contentBlock, { type: "text", text: prompt }] }],
        }),
      });
      const data = await response.json();
      if (data.error) throw new Error(data.error.message);
      const text = data.content?.map(i => i.text || "").join("") || "";
      const clean = text.replace(/```json|```/g, "").trim();
      setScanResult(JSON.parse(clean));
    } catch (err) {
      setScanResult({ error: "Não foi possível processar. Verifique sua API key ou tente outra imagem." });
    } finally {
      setIsScanning(false);
    }
  }, [apiKey]);

  const confirmScan = () => {
    if (!scanResult?.expenses) return;
    setExpenses(prev => [...prev, ...scanResult.expenses.map((e, i) => ({ ...e, id: Date.now() + i }))]);
    setScanResult(null);
    setView("dashboard");
  };

  const addExpense = () => {
    if (!newExpense.desc || !newExpense.amount) return;
    setExpenses(prev => [...prev, { ...newExpense, id: Date.now(), amount: parseFloat(newExpense.amount), currentInstallment: 1 }]);
    setNewExpense({ desc: "", amount: "", category: "outros", date: new Date().toISOString().split("T")[0], paid: false, installments: 1 });
    setShowAddModal(false);
  };

  const togglePaid = (id) => setExpenses(prev => prev.map(e => e.id === id ? { ...e, paid: !e.paid } : e));
  const deleteExpense = (id) => setExpenses(prev => prev.filter(e => e.id !== id));

  return (
    <div style={{ fontFamily: "'DM Sans', sans-serif", background: "#0A0A0F", minHeight: "100vh", color: "#E8E8F0", paddingTop: "env(safe-area-inset-top)" }}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet" />
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        .card { background: #13131A; border: 1px solid #1E1E2E; border-radius: 16px; }
        .btn-primary { background: #7C5CFC; color: #fff; border: none; border-radius: 10px; padding: 10px 20px; font-family: 'DM Sans', sans-serif; font-size: 14px; font-weight: 600; cursor: pointer; transition: all .2s; }
        .btn-primary:active { opacity: 0.8; transform: scale(0.98); }
        .btn-ghost { background: transparent; color: #888; border: 1px solid #222; border-radius: 10px; padding: 10px 20px; font-family: 'DM Sans', sans-serif; font-size: 14px; cursor: pointer; transition: all .2s; }
        .nav-item { padding: 8px 16px; border-radius: 8px; font-size: 13px; font-weight: 500; cursor: pointer; transition: all .2s; color: #666; border: none; background: transparent; font-family: 'DM Sans', sans-serif; }
        .nav-item.active { background: #1A1A2E; color: #7C5CFC; }
        .input-field { background: #0F0F18; border: 1px solid #1E1E2E; border-radius: 10px; padding: 10px 14px; color: #E8E8F0; font-family: 'DM Sans', sans-serif; font-size: 14px; width: 100%; outline: none; transition: border-color .2s; }
        .input-field:focus { border-color: #7C5CFC; }
        .input-field option { background: #13131A; }
        .modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,.8); display: flex; align-items: flex-end; justify-content: center; z-index: 100; }
        .modal-sheet { background: #13131A; border: 1px solid #1E1E2E; border-radius: 20px 20px 0 0; width: 100%; max-width: 500px; padding: 24px 24px calc(24px + env(safe-area-inset-bottom)); }
        .expense-row { display: flex; align-items: center; gap: 12px; padding: 12px 16px; transition: background .15s; }
        .check-btn { width: 24px; height: 24px; border-radius: 50%; border: 2px solid #333; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; background: transparent; }
        .check-btn.checked { background: #22C55E; border-color: #22C55E; }
        .pulse { animation: pulse 1.5s ease-in-out infinite; }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.4} }
        .bar-fill { transition: width .6s cubic-bezier(.4,0,.2,1); }
        select.input-field { -webkit-appearance: none; }
        ::-webkit-scrollbar { display: none; }
      `}</style>

      {/* Header */}
      <div style={{ padding: "20px 20px 0", maxWidth: 500, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <div style={{ fontSize: 10, color: "#7C5CFC", fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", marginBottom: 2 }}>Controle Financeiro</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>Minhas Finanças 💸</div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => setShowKeyModal(true)} style={{ background: "#1A1A2E", border: "1px solid #2A2A4A", borderRadius: 10, padding: "8px 12px", color: "#7C5CFC", fontSize: 13, cursor: "pointer", fontFamily: "'DM Sans',sans-serif" }}>🔑 API</button>
            <button className="btn-primary" onClick={() => setShowAddModal(true)} style={{ padding: "8px 14px" }}>+ Gasto</button>
          </div>
        </div>
        <div style={{ display: "flex", gap: 4, marginBottom: 20, overflowX: "auto" }}>
          {[["dashboard","📊"],["gastos","📋"],["scan","📷"]].map(([v, icon]) => (
            <button key={v} className={`nav-item${view === v ? " active" : ""}`} onClick={() => setView(v)}>{icon} {v.charAt(0).toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 500, margin: "0 auto", padding: "0 20px calc(40px + env(safe-area-inset-bottom))" }}>

        {/* DASHBOARD */}
        {view === "dashboard" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
              {MONTHS.map((m, i) => (
                <button key={i} onClick={() => setSelectedMonth(i)} style={{ padding: "5px 12px", borderRadius: 8, border: "1px solid", borderColor: selectedMonth === i ? "#7C5CFC" : "#1E1E2E", background: selectedMonth === i ? "#1A1A2E" : "transparent", color: selectedMonth === i ? "#7C5CFC" : "#555", fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", fontFamily: "'DM Sans',sans-serif" }}>{m}</button>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {[
                { label: "Total do Mês", value: formatBRL(totalMonth), accent: "#7C5CFC" },
                { label: "Total do Ano", value: formatBRL(totalYear), accent: "#4ECDC4" },
                { label: "Pago", value: formatBRL(paidMonth), accent: "#22C55E" },
                { label: "Pendente", value: formatBRL(pendingMonth), accent: "#FF6B6B" },
              ].map((k, i) => (
                <div key={i} className="card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 10, color: "#555", fontWeight: 600, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>{k.label}</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: k.accent, fontFamily: "'DM Mono', monospace" }}>{k.value}</div>
                </div>
              ))}
            </div>
            {totalMonth > 0 && (
              <div className="card" style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Progresso</span>
                  <span style={{ fontSize: 11, color: "#666" }}>{Math.round((paidMonth / totalMonth) * 100)}% pago</span>
                </div>
                <div style={{ height: 8, background: "#1A1A1A", borderRadius: 99, overflow: "hidden" }}>
                  <div className="bar-fill" style={{ height: "100%", background: "linear-gradient(90deg, #22C55E, #4ECDC4)", borderRadius: 99, width: `${(paidMonth / totalMonth) * 100}%` }} />
                </div>
              </div>
            )}
            {categoryTotals.length > 0 && (
              <div className="card" style={{ padding: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 12 }}>Por Categoria — {MONTHS[selectedMonth]}</div>
                {categoryTotals.map(cat => (
                  <div key={cat.id} style={{ marginBottom: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <span style={{ fontSize: 12 }}>{cat.icon} {cat.label}</span>
                      <span style={{ fontSize: 12, fontFamily: "'DM Mono',monospace", color: cat.color }}>{formatBRL(cat.total)}</span>
                    </div>
                    <div style={{ height: 5, background: "#111", borderRadius: 99 }}>
                      <div className="bar-fill" style={{ height: "100%", background: cat.color, borderRadius: 99, width: `${(cat.total / totalMonth) * 100}%`, opacity: 0.8 }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 12 }}>Ano {selectedYear}</div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 70 }}>
                {monthlyData.map((d, i) => (
                  <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                    <div onClick={() => setSelectedMonth(i)} style={{ width: "100%", background: i === selectedMonth ? "#7C5CFC" : "#1E1E2E", borderRadius: "3px 3px 0 0", height: `${(d.total / maxMonthly) * 55}px`, minHeight: d.total > 0 ? 3 : 0, cursor: "pointer" }} />
                    <span style={{ fontSize: 8, color: i === selectedMonth ? "#7C5CFC" : "#333", fontWeight: 600 }}>{d.month}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* GASTOS */}
        {view === "gastos" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
              {MONTHS.map((m, i) => (
                <button key={i} onClick={() => setSelectedMonth(i)} style={{ padding: "5px 12px", borderRadius: 8, border: "1px solid", borderColor: selectedMonth === i ? "#7C5CFC" : "#1E1E2E", background: selectedMonth === i ? "#1A1A2E" : "transparent", color: selectedMonth === i ? "#7C5CFC" : "#555", fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", fontFamily: "'DM Sans',sans-serif" }}>{m}</button>
              ))}
            </div>
            {monthExpenses.length === 0 ? (
              <div className="card" style={{ padding: 40, textAlign: "center", color: "#444" }}>
                <div style={{ fontSize: 32, marginBottom: 10 }}>🪹</div>
                <div style={{ fontSize: 13 }}>Nenhum gasto em {MONTHS[selectedMonth]}</div>
              </div>
            ) : (
              <div className="card" style={{ overflow: "hidden" }}>
                {monthExpenses.sort((a, b) => new Date(b.date) - new Date(a.date)).map((e, idx) => {
                  const cat = CATEGORIES.find(c => c.id === e.category) || CATEGORIES[7];
                  return (
                    <div key={e.id}>
                      {idx > 0 && <div style={{ height: 1, background: "#0F0F18", margin: "0 16px" }} />}
                      <div className="expense-row">
                        <button className={`check-btn${e.paid ? " checked" : ""}`} onClick={() => togglePaid(e.id)}>
                          {e.paid && <span style={{ color: "#fff", fontSize: 11 }}>✓</span>}
                        </button>
                        <div style={{ width: 32, height: 32, borderRadius: 10, background: cat.color + "22", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, flexShrink: 0 }}>{cat.icon}</div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 500, opacity: e.paid ? 0.45 : 1, textDecoration: e.paid ? "line-through" : "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.desc}</div>
                          <div style={{ fontSize: 10, color: "#555", marginTop: 2, display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <span>{new Date(e.date + "T12:00").toLocaleDateString("pt-BR")}</span>
                            {e.installments > 1 && <span style={{ color: "#7C5CFC" }}>{e.currentInstallment}/{e.installments}x</span>}
                            <span style={{ padding: "1px 6px", borderRadius: 4, background: e.paid ? "#22C55E22" : "#FF6B6B22", color: e.paid ? "#22C55E" : "#FF6B6B", fontSize: 10, fontWeight: 600 }}>{e.paid ? "Pago" : "Pendente"}</span>
                          </div>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <div style={{ fontSize: 13, fontWeight: 700, fontFamily: "'DM Mono',monospace", color: e.paid ? "#555" : "#E8E8F0" }}>{formatBRL(e.amount)}</div>
                          <button onClick={() => deleteExpense(e.id)} style={{ background: "none", border: "none", color: "#2A2A2A", cursor: "pointer", fontSize: 13, marginTop: 2 }}>🗑</button>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div style={{ padding: "12px 16px", borderTop: "1px solid #0F0F18", display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "#666" }}>Total {MONTHS[selectedMonth]}</span>
                  <span style={{ fontSize: 14, fontWeight: 700, fontFamily: "'DM Mono',monospace", color: "#7C5CFC" }}>{formatBRL(totalMonth)}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SCAN */}
        {view === "scan" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="card" style={{ padding: 20 }}>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>📷 Escanear Documento com IA</div>
              <div style={{ fontSize: 12, color: "#666", marginBottom: 18, lineHeight: 1.7 }}>
                Envie foto ou PDF do extrato/fatura. A IA extrai e categoriza tudo automaticamente.
              </div>
              {!apiKey && (
                <div style={{ background: "#1F1A0D", border: "1px solid #3A2A0A", borderRadius: 12, padding: 12, marginBottom: 16 }}>
                  <div style={{ fontSize: 12, color: "#F0A500", fontWeight: 600, marginBottom: 4 }}>⚠ API Key necessária</div>
                  <div style={{ fontSize: 11, color: "#666", marginBottom: 10 }}>Configure sua chave da Anthropic para usar o escaneamento com IA.</div>
                  <button className="btn-primary" onClick={() => setShowKeyModal(true)} style={{ fontSize: 12, padding: "8px 14px" }}>Configurar API Key</button>
                </div>
              )}
              {!isScanning && !scanResult && (
                <>
                  <input ref={fileRef} type="file" accept="image/*,application/pdf" style={{ display: "none" }} onChange={e => handleFileUpload(e.target.files[0])} />
                  <button className="btn-primary" onClick={() => fileRef.current.click()} style={{ width: "100%", padding: 14, fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                    <span style={{ fontSize: 18 }}>📂</span> Selecionar Arquivo
                  </button>
                </>
              )}
              {isScanning && (
                <div style={{ textAlign: "center", padding: 28 }}>
                  <div className="pulse" style={{ fontSize: 36, marginBottom: 12 }}>🔍</div>
                  <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Analisando documento...</div>
                  <div style={{ fontSize: 12, color: "#666" }}>A IA está lendo seus gastos</div>
                </div>
              )}
              {scanResult && !scanResult.error && (
                <div>
                  <div style={{ background: "#0D1F0D", border: "1px solid #1A3A1A", borderRadius: 10, padding: 12, marginBottom: 14 }}>
                    <div style={{ fontSize: 12, color: "#22C55E", fontWeight: 600, marginBottom: 3 }}>✓ {scanResult.expenses?.length} gastos encontrados</div>
                    <div style={{ fontSize: 11, color: "#555" }}>{scanResult.summary}</div>
                  </div>
                  <div style={{ maxHeight: 260, overflowY: "auto", marginBottom: 14 }}>
                    {scanResult.expenses?.map((e, i) => {
                      const cat = CATEGORIES.find(c => c.id === e.category) || CATEGORIES[7];
                      return (
                        <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: "1px solid #0F0F18" }}>
                          <span style={{ fontSize: 16 }}>{cat.icon}</span>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 12, fontWeight: 500 }}>{e.desc}</div>
                            <div style={{ fontSize: 10, color: "#555" }}>{cat.label} · {e.date}</div>
                          </div>
                          <span style={{ fontSize: 12, fontWeight: 700, fontFamily: "'DM Mono',monospace", color: "#7C5CFC" }}>{formatBRL(e.amount)}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn-primary" onClick={confirmScan} style={{ flex: 1 }}>✓ Importar Tudo</button>
                    <button className="btn-ghost" onClick={() => setScanResult(null)}>Cancelar</button>
                  </div>
                </div>
              )}
              {scanResult?.error && (
                <div style={{ background: "#1F0D0D", border: "1px solid #3A1A1A", borderRadius: 10, padding: 12 }}>
                  <div style={{ fontSize: 12, color: "#FF6B6B", fontWeight: 600, marginBottom: 4 }}>⚠ Erro</div>
                  <div style={{ fontSize: 12, color: "#666", marginBottom: 10 }}>{scanResult.error}</div>
                  <button className="btn-ghost" onClick={() => setScanResult(null)} style={{ fontSize: 12, padding: "7px 14px" }}>Tentar novamente</button>
                </div>
              )}
            </div>
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: "#555", marginBottom: 8 }}>💡 Dicas</div>
              {["Boa iluminação na foto", "PDFs de bancos digitais funcionam bem", "Inclua todo o extrato na imagem", "Comprovantes de pagamento também"].map((tip, i) => (
                <div key={i} style={{ fontSize: 11, color: "#444", padding: "5px 0", borderBottom: i < 3 ? "1px solid #0F0F18" : "none", display: "flex", gap: 6 }}>
                  <span style={{ color: "#7C5CFC" }}>→</span> {tip}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Add Modal */}
      {showAddModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowAddModal(false)}>
          <div className="modal-sheet">
            <div style={{ width: 36, height: 4, background: "#2A2A3A", borderRadius: 99, margin: "0 auto 20px" }} />
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 18 }}>Novo Gasto</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ fontSize: 10, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Descrição</label>
                <input className="input-field" placeholder="Ex: Supermercado, Netflix..." value={newExpense.desc} onChange={e => setNewExpense(p => ({...p, desc: e.target.value}))} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ fontSize: 10, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Valor (R$)</label>
                  <input className="input-field" type="number" placeholder="0,00" value={newExpense.amount} onChange={e => setNewExpense(p => ({...p, amount: e.target.value}))} />
                </div>
                <div>
                  <label style={{ fontSize: 10, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Data</label>
                  <input className="input-field" type="date" value={newExpense.date} onChange={e => setNewExpense(p => ({...p, date: e.target.value}))} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 10, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Categoria</label>
                <select className="input-field" value={newExpense.category} onChange={e => setNewExpense(p => ({...p, category: e.target.value}))}>
                  {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.icon} {c.label}</option>)}
                </select>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ fontSize: 10, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Parcelas</label>
                  <input className="input-field" type="number" min="1" value={newExpense.installments} onChange={e => setNewExpense(p => ({...p, installments: parseInt(e.target.value)||1}))} />
                </div>
                <div>
                  <label style={{ fontSize: 10, color: "#555", fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Status</label>
                  <select className="input-field" value={newExpense.paid} onChange={e => setNewExpense(p => ({...p, paid: e.target.value === "true"}))}>
                    <option value="false">⏳ Pendente</option>
                    <option value="true">✓ Pago</option>
                  </select>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <button className="btn-primary" onClick={addExpense} style={{ flex: 1 }}>Adicionar</button>
                <button className="btn-ghost" onClick={() => setShowAddModal(false)}>Cancelar</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* API Key Modal */}
      {showKeyModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowKeyModal(false)}>
          <div className="modal-sheet">
            <div style={{ width: 36, height: 4, background: "#2A2A3A", borderRadius: 99, margin: "0 auto 20px" }} />
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>🔑 API Key da Anthropic</div>
            <div style={{ fontSize: 12, color: "#666", marginBottom: 16, lineHeight: 1.7 }}>
              Para escanear documentos com IA, você precisa de uma chave da Anthropic. Obtenha em{" "}
              <a href="https://console.anthropic.com" target="_blank" rel="noreferrer" style={{ color: "#7C5CFC" }}>console.anthropic.com</a>
              . A chave fica salva só no seu dispositivo.
            </div>
            <input
              className="input-field"
              type="password"
              placeholder="sk-ant-..."
              defaultValue={apiKey}
              id="apikey-input"
              style={{ marginBottom: 14 }}
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn-primary" onClick={() => saveApiKey(document.getElementById("apikey-input").value)} style={{ flex: 1 }}>Salvar</button>
              <button className="btn-ghost" onClick={() => setShowKeyModal(false)}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
