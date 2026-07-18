import { apiBaseUrl } from '../data/http.js';

const apiOrigin = new URL(apiBaseUrl || '/', window.location.origin);
const canvasUrl = new URL('/growth-canvas/', apiOrigin).toString();

export default function CanvasWorkspace() {
  return (
    <div className="h-full min-h-0 w-full overflow-hidden bg-white">
      <iframe
        className="h-full w-full border-0 bg-white"
        src={canvasUrl}
        title="AI 创作画布"
        allow="clipboard-read; clipboard-write; fullscreen"
      />
    </div>
  );
}
