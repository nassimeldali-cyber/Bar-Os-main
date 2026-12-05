-- Ensure service_request_type includes ICE_REQUEST and ASHTRAY_REQUEST
ALTER TYPE public.service_request_type ADD VALUE IF NOT EXISTS 'ICE_REQUEST';
ALTER TYPE public.service_request_type ADD VALUE IF NOT EXISTS 'ASHTRAY_REQUEST';
