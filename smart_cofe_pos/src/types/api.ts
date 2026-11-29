export interface ApiResponse<T> {
  success: boolean;
  data: T;
  requestId: string;
  timestamp: string;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: {
    items: T[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
  requestId: string;
  timestamp: string;
}

export interface ValidationErrorDetail {
  field: string;
  code: string;
  message: string;
}

export interface ApiError {
  success: false;
  error: {
    code: string; // e.g. "ORDER_STATUS_CONFLICT", "AUTH_UNAUTHORIZED", "STORE_ACCESS_DENIED"
    message: string;
    details?: ValidationErrorDetail[];
  };
  requestId: string;
  correlationId?: string;
  timestamp: string;
}
