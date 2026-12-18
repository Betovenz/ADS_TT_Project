"use client";

import { useEffect, useState } from "react";
import type { UserSession } from "@/modules/auth/LoginScreen";

type PageKey = "dashboard" | "accounts" | "campaigns" | "rules" | "logs";

type TtAccount = {
  id: number;
  account_name: string;
  cookie_status: string;
};

const NAV_ITEMS: Array<{ key: PageKey; label: string }> = [
  { key: "dashboard", label: "ภาพรวม" },
  { key: "accounts", label: "บัญชี TikTok Seller" },
  { key: "campaigns", label: "แคมเปญ GMV Max" },
  { key: "rules", label: "กฎบอทอัตโนมัติ" },
  { key: "logs", label: "ประวัติการทำงาน" },
];

export function BotWorkspace({ session, onLogout }: { session: UserSession; onLogout: () => void }) {
  const [page, setPage] = useState<PageKey>("dashboard");
  const [accounts, setAccounts] = useState<TtAccount[]>([]);
  const [accountName, setAccountName] = useState("");
  const [cookieValue, setCookieValue] = useState("");
  const [notice, setNotice] = useState("");

  async function loadAccounts() {
    const res = await fetch("/api/tiktok/accounts");
    const data = await res.json().catch(() => ({}));
    if (data.ok) setAccounts(data.accounts ?? []);
  }

  useEffect(() => {
    void loadAccounts();
  }, []);

  async function connectAccount(event: React.FormEvent) {
    event.preventDefault();
    setNotice("");
    const res = await fetch("/api/tiktok/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account_name: accountName, cookie_value: cookieValue }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setNotice(data.error ?? "เชื่อมต่อบัญชีไม่สำเร็จ");
      return;
    }
    setAccountName("");
    setCookieValue("");
    setNotice(data.message ?? "บันทึกบัญชีสำเร็จ");
    await loadAccounts();
  }

  return (
    <div className="min-h-screen flex bg-slate-100 text-slate-900">
      <aside className="w-60 shrink-0 bg-[#0b172a] text-white flex flex-col justify-between p-5">
        <div>
          <div className="flex items-center gap-3 pb-5 border-b border-white/10">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-600 text-xs font-black">ADS</div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-blue-300">ADS TT Project</p>
              <p className="text-xs text-slate-300">{session.package_name ?? "Standard"}</p>
            </div>
          </div>
          <nav className="mt-5 space-y-1.5">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.key}
                onClick={() => setPage(item.key)}
                className={`w-full text-left rounded-xl px-3.5 py-2.5 text-sm font-bold transition ${
                  page === item.key ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/10"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
        <div className="border-t border-white/10 pt-4 space-y-2">
          <p className="text-xs text-slate-300 truncate">{session.display_name}</p>
          <button onClick={onLogout} className="w-full rounded-lg bg-white/10 py-2 text-xs font-bold hover:bg-white/20">ออกจากระบบ</button>
        </div>
      </aside>

      <main className="flex-1 p-6 space-y-6">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-black">{NAV_ITEMS.find((n) => n.key === page)?.label}</h1>
          <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-700">TikTok Seller Direct</span>
        </header>

        {page === "dashboard" && (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-bold text-slate-500">ร้านค้า TikTok ที่เชื่อมต่อ</p>
              <p className="mt-2 text-3xl font-black">{accounts.length}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-bold text-slate-500">กฎบอทอัตโนมัติ</p>
              <p className="mt-2 text-3xl font-black">พร้อมใช้งาน Phase 3</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-bold text-slate-500">สถานะระบบ</p>
              <p className="mt-2 text-3xl font-black text-emerald-600">Online</p>
            </div>
          </div>
        )}

        {page === "accounts" && (
          <div className="space-y-5">
            <form onSubmit={connectAccount} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-base font-black">เชื่อมต่อร้านค้า TikTok Seller ด้วย Cookie</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <input value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="ชื่อร้าน (เช่น ADS Store Main)" className="h-10 rounded-xl border border-slate-300 px-3 text-sm" />
                <input required type="password" value={cookieValue} onChange={(e) => setCookieValue(e.target.value)} placeholder="วาง Cookie จาก seller-th.tiktok.com" className="h-10 rounded-xl border border-slate-300 px-3 text-sm" />
              </div>
              {notice && <p className="text-xs font-bold text-blue-700">{notice}</p>}
              <button className="h-10 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white hover:bg-blue-700">ตรวจสอบและบันทึก</button>
            </form>
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr><th className="px-4 py-3">ชื่อร้าน</th><th>สถานะ Cookie</th></tr>
                </thead>
                <tbody>
                  {accounts.map((acc) => (
                    <tr key={acc.id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-bold">{acc.account_name}</td>
                      <td><span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">{acc.cookie_status}</span></td>
                    </tr>
                  ))}
                  {accounts.length === 0 && (
                    <tr><td colSpan={2} className="px-4 py-6 text-center text-xs text-slate-400">ยังไม่มีร้านค้า TikTok ที่เชื่อมต่อ</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {(page === "campaigns" || page === "rules" || page === "logs") && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <p className="text-base font-bold text-slate-700">โมดูล {NAV_ITEMS.find((n) => n.key === page)?.label} พร้อมสำหรับต่อยอดใน Phase 2–3</p>
            <p className="mt-1 text-xs text-slate-400">เชื่อมต่อ Cookie ในแท็บ &quot;บัญชี TikTok Seller&quot; ก่อนเพื่อดึงแคมเปญจริง</p>
          </div>
        )}
      </main>
    </div>
  );
}
