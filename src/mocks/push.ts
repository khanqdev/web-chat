import { http, HttpResponse } from 'msw'

import { BASE, error, sessionUser } from './util'

// Khoá công khai mẫu, đúng định dạng để trình duyệt chấp nhận; mock không gửi push thật
const PUBLIC_KEY = 'BP1pReMAfKKl7btNDakUbkUpwyMYtQ4RIaFVbtr-MqiPtBuwczv8LLEKwb0STm2qDVvfmkvie5Do2QZ29tmTLYQ'

const noContent = ({ request }: { request: Request }) =>
  sessionUser(request) ? new HttpResponse(null, { status: 204 }) : error(401, 'UNAUTHORIZED')

export const pushHandlers = [
  http.get(`${BASE}/push/vapid-public-key`, ({ request }) =>
    sessionUser(request) ? HttpResponse.json({ publicKey: PUBLIC_KEY }) : error(401, 'UNAUTHORIZED'),
  ),
  http.post(`${BASE}/push/subscriptions`, noContent),
  http.delete(`${BASE}/push/subscriptions`, noContent),
]
