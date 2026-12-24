// Isolated financial component test entry. This is excluded from the production build.
import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { WorkspaceProvider } from "../src/context";
import { WorkspaceLayout } from "../src/components/Layout";
import { Dashboard } from "../src/pages/Dashboard";
import { UploadPage } from "../src/pages/Upload";
import { TransactionPage } from "../src/pages/Transactions";
import { Insights } from "../src/pages/Insights";
import { Budgets } from "../src/pages/Budgets";
import "../styles.css";

createRoot(document.getElementById("root")).render(<MemoryRouter initialEntries={["/home"]}>
  <WorkspaceProvider><WorkspaceLayout ready>
    <Routes>
      <Route path="/home" element={<Dashboard/>}/><Route path="/upload" element={<UploadPage/>}/>
      <Route path="/review" element={<TransactionPage review/>}/><Route path="/history" element={<TransactionPage/>}/>
      <Route path="/insights" element={<Insights/>}/><Route path="/budgets" element={<Budgets/>}/>
    </Routes>
  </WorkspaceLayout></WorkspaceProvider>
</MemoryRouter>);
