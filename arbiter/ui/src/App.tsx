import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import { AppProviders } from "./lib/providers";
import { Layout } from "./components/Layout";
import { MarketsList } from "./pages/MarketsList";
import { MarketDetail } from "./pages/MarketDetail";
import { CreateMarket } from "./pages/CreateMarket";
import { Portfolio } from "./pages/Portfolio";
import { Oracle } from "./pages/Oracle";

function NotFound() {
  return (
    <div className="empty">
      <div className="big">404 · No such market</div>
      <p>
        The board has nothing for that route.{" "}
        <Link to="/" style={{ color: "var(--green-2)" }}>
          Back to markets →
        </Link>
      </p>
    </div>
  );
}

export function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<MarketsList />} />
            <Route path="market/:address" element={<MarketDetail />} />
            <Route path="create" element={<CreateMarket />} />
            <Route path="portfolio" element={<Portfolio />} />
            <Route path="oracle" element={<Oracle />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppProviders>
  );
}
