import { apiRequest } from "../../shared/api/http";

export const changePassword = (oldPassword: string, newPassword: string) => apiRequest<{ message: string }>("/api/auth/change-password", {
  method: "POST",
  body: JSON.stringify({ oldPassword, newPassword }),
});

export const checkFeature = (feature: "basic-progress" | "mentor-chat", signal?: AbortSignal) => apiRequest<{ message: string }>(`/api/features/${feature}/check`, { signal });
