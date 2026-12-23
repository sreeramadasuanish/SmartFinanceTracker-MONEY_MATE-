import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import parse from "html-react-parser";
import { House, Upload, CircleCheck, List, ChartNoAxesCombined, WalletCards, Settings, PanelLeftClose, Menu, FileUp, Download, Info, ArrowUpRight, ArrowDownLeft, PiggyBank } from "lucide-react";
import shell from "../shell.html?raw";
import "../styles.css";

const icons = {
  home: House, upload: Upload, review: CircleCheck, history: List,
  insights: ChartNoAxesCombined, budgets: WalletCards, settings: Settings,
  collapse: PanelLeftClose, menu: Menu, file: FileUp, download: Download, info: Info,
  spend: ArrowUpRight, income: ArrowDownLeft, saved: PiggyBank
};

function AppIcon({ name, className = "" }) {
  const Icon = icons[name];
  return Icon ? <Icon className={className} size={19} strokeWidth={1.8} aria-hidden="true" /> : null;
}

function AuthVisual() {
  return <section className="auth-visual" aria-hidden="true">
    <div className="auth-visual-mark"><ChartNoAxesCombined size={25} strokeWidth={1.7}/></div>
    <div className="auth-art">
      <svg viewBox="0 0 420 190" fill="none">
        <path d="M0 155H420M0 110H420M0 65H420M0 20H420" stroke="currentColor" opacity=".15"/>
        <path d="M0 151C35 151 48 130 78 133S125 151 153 116 196 107 221 85 258 93 284 65 326 75 351 44 393 41 420 12" stroke="#65d7c4" strokeWidth="3" strokeLinecap="round"/>
      </svg>
    </div>
    <p className="auth-visual-kicker">PERSONAL FINANCE WORKSPACE</p>
    <h2>Clarity for every transaction.</h2>
    <p>Track spending, review activity and manage budgets in one place.</p>
  </section>;
}

function Interface() {
  const body = shell.match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];
  return parse(body, { replace(node) {
    if (!node.attribs) return;
    const attrs = node.attribs;
    if (attrs.class === "nav-icon") return <AppIcon name={node.parent?.attribs?.["data-screen"]} className="nav-icon"/>;
    if (attrs["data-icon"]) return <AppIcon name={attrs["data-icon"]} className={attrs.class || ""}/>;
    if (attrs.id === "auth-visual-slot") return <AuthVisual/>;
  }});
}

flushSync(() => createRoot(document.getElementById("root")).render(<Interface/>));
const sidebar = document.querySelector(".sidebar");
const menu = document.querySelector("#mobile-menu");
const collapse = document.querySelector("#sidebar-collapse");
const backdrop = document.querySelector("#nav-backdrop");
function closeMenu() {
  document.body.classList.remove("nav-open");
  menu.setAttribute("aria-expanded", "false");
}
menu.addEventListener("click", () => {
  const open = document.body.classList.toggle("nav-open");
  menu.setAttribute("aria-expanded", String(open));
});
backdrop.addEventListener("click", closeMenu);
collapse.addEventListener("click", () => {
  const collapsed = document.body.classList.toggle("sidebar-collapsed");
  collapse.setAttribute("aria-expanded", String(!collapsed));
  collapse.title = collapsed ? "Expand sidebar" : "Collapse sidebar";
});
sidebar.addEventListener("click", event => {
  if (event.target.closest(".nav-link, .brand")) closeMenu();
});
document.addEventListener("keydown", event => { if (event.key === "Escape") closeMenu(); });
await import("../app.js");
document.dispatchEvent(new Event("sft-ready"));

document.querySelector("#sidebar-profile").addEventListener("click", () => {
  closeMenu();
  document.querySelector("#profile-open").click();
});
document.querySelectorAll(".nav-link").forEach(button => {
  const label = button.querySelector("span")?.textContent?.trim();
  if (label) button.title = label;
});
