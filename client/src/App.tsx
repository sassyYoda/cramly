import { Route, Routes } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { DashboardPage } from "@/pages/DashboardPage";
import { DeckEditorPage } from "@/pages/DeckEditorPage";
import { GeneratePage } from "@/pages/GeneratePage";
import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { QuizHistoryPage } from "@/pages/QuizHistoryPage";
import { QuizRoomPage } from "@/pages/QuizRoomPage";
import { SharedDeckPage } from "@/pages/SharedDeckPage";
import { SignupPage } from "@/pages/SignupPage";
import { StudyPage } from "@/pages/StudyPage";

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/shared/:shareId" element={<SharedDeckPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/generate" element={<GeneratePage />} />
          <Route path="/decks/:deckId" element={<DeckEditorPage />} />
          <Route path="/decks/:deckId/study" element={<StudyPage />} />
          <Route path="/quizzes" element={<QuizHistoryPage />} />
          <Route path="/quiz/:code" element={<QuizRoomPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
