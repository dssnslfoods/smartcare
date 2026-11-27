import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import Index from "./pages/Index.tsx";
import MasterData from "./pages/MasterData.tsx";
import ComplaintForm from "./pages/ComplaintForm.tsx";
import ComplaintList from "./pages/ComplaintList.tsx";
import Login from "./pages/Login.tsx";
import NotFound from "./pages/NotFound.tsx";
import UserManagement from "./pages/UserManagement.tsx";
import RolePermissions from "./pages/RolePermissions.tsx";
import CloseCaseAdjust from "./pages/CloseCaseAdjust.tsx";
import CallCountAdjust from "./pages/CallCountAdjust.tsx";
import ExecutiveBrief from "./pages/ExecutiveBrief.tsx";
import ChangePassword from "./pages/ChangePassword.tsx";
import GrievancePublic from "./pages/GrievancePublic.tsx";
import GrievanceTrack from "./pages/GrievanceTrack.tsx";
import GrievanceInbox from "./pages/GrievanceInbox.tsx";
import GrievanceDetail from "./pages/GrievanceDetail.tsx";
import GrievanceSettings from "./pages/GrievanceSettings.tsx";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<ProtectedRoute resource="dashboard"><Index /></ProtectedRoute>} />
            <Route path="/master-data" element={<ProtectedRoute resource="master_data"><MasterData /></ProtectedRoute>} />
            <Route path="/users" element={<ProtectedRoute resource="user_management"><UserManagement /></ProtectedRoute>} />
            <Route path="/permissions" element={<ProtectedRoute resource="role_permissions"><RolePermissions /></ProtectedRoute>} />
            <Route path="/complaints" element={<ProtectedRoute resource="complaint_list"><ComplaintList /></ProtectedRoute>} />
            <Route path="/complaints/new" element={<ProtectedRoute resource="complaint_form"><ComplaintForm /></ProtectedRoute>} />
            <Route path="/close-case-adjust" element={<ProtectedRoute resource="close_case_adjust"><CloseCaseAdjust /></ProtectedRoute>} />
            <Route path="/call-count-adjust" element={<ProtectedRoute resource="call_count_adjust"><CallCountAdjust /></ProtectedRoute>} />
            <Route path="/executive-brief" element={<ProtectedRoute resource="dashboard"><ExecutiveBrief /></ProtectedRoute>} />
            <Route path="/change-password" element={<ProtectedRoute><ChangePassword /></ProtectedRoute>} />
            {/* ร้องเรียนภายใน: ฟอร์มพนักงาน (สาธารณะ ไม่ต้อง login) */}
            <Route path="/g/track" element={<GrievanceTrack />} />
            <Route path="/g/:token" element={<GrievancePublic />} />
            {/* ร้องเรียนภายใน: หลังบ้าน (สิทธิ์อ่านเนื้อหาตัดสินที่ฐานข้อมูล) */}
            <Route path="/grievances" element={<ProtectedRoute><GrievanceInbox /></ProtectedRoute>} />
            <Route path="/grievances/settings" element={<ProtectedRoute resource="grievance_admin"><GrievanceSettings /></ProtectedRoute>} />
            <Route path="/grievances/:id" element={<ProtectedRoute><GrievanceDetail /></ProtectedRoute>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
