import { render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../App.jsx';
import { server } from '../mocks/server.js';

/** Mở ứng dụng tại một đường dẫn, với tư cách `user` hoặc khách khi bỏ trống. */
export function renderApp(route = '/', user = null) {
  if (user) server.use(http.get('/api/auth/me', () => HttpResponse.json(user)));
  return render(<MemoryRouter initialEntries={[route]}><App /></MemoryRouter>);
}
