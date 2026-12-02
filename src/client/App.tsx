import { DisplayPage } from "./components/DisplayPage.js";
import { StudioPage } from "./components/StudioPage.js";

export function App() {
  const isDisplayRoute =
    typeof window !== "undefined" &&
    window.location.pathname.startsWith("/display");

  return isDisplayRoute ? <DisplayPage /> : <StudioPage />;
}
