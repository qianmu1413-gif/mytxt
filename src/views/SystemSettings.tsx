import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { normalizeApiErrorMessage } from '../data/http.js';
import {
  fetchAiGatewaySettings,
  saveAiGatewaySettings,
  testAiGatewaySettings,
} from '../data/extraApis.js';

const defaultAiSettings = {
  enabled: true,
  base_url: 'https://366678.xyz/v1',
  api_key: '',
  api_key_set: false,
  api_key_preview: '',
  text_model: 'gpt-5.4-mini',
  image_base_url: 'https://366678.xyz/v1',
  image_api_key: '',
  image_api_key_set: false,
  image_api_key_preview: '',
  image_model: 'gpt-image-2',
  image_strict_model_match: true,
  timeout_seconds: 60,
  apply_to_captcha: true,
  configured: false,
};

const Field = ({
  label,
  value,
  placeholder,
  type = 'text',
  onChange,
  disabled = false,
}: {
  label: string;
  value: string | number;
  placeholder?: string;
  type?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) => (
  <label className={cn('min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2', disabled && 'opacity-60')}>
    <span className="block text-[10px] font-black text-slate-400">{label}</span>
    <input
      type={type}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className="mt-1 h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 text-sm font-bold text-slate-900 outline-none transition placeholder:text-slate-300 focus:border-blue-400 disabled:cursor-not-allowed"
    />
  </label>
);

const ToggleButton = ({
  active,
  label,
  icon: Icon,
  onClick,
  disabled = false,
}: {
  active: boolean;
  label: string;
  icon: any;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={cn(
      'flex h-9 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-black transition',
      disabled
        ? 'cursor-not-allowed border-slate-100 bg-slate-100 text-slate-400'
        : active
          ? 'border-blue-300 bg-blue-50 text-blue-700'
          : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
    )}
  >
    <Icon className="h-3.5 w-3.5" />
    {label}
  </button>
);

export default function SystemSettings() {
  const [aiSettings, setAiSettings] = useState(() => defaultAiSettings);
  const [aiLoading, setAiLoading] = useState(true);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string }>({
    type: 'info',
    text: '正在读取 AI 接口',
  });

  const updateAiSettings = (patch: Partial<typeof defaultAiSettings>) => {
    setAiStatus({ type: 'info', text: '配置已修改，保存后生效' });
    setAiSettings((prev) => ({ ...prev, ...patch }));
  };

  const aiPayload = () => ({
    enabled: aiSettings.enabled,
    base_url: String(aiSettings.base_url || '').trim(),
    api_key: String(aiSettings.api_key || '').trim(),
    text_model: String(aiSettings.text_model || '').trim(),
    image_base_url: String(aiSettings.image_base_url || '').trim(),
    image_api_key: String(aiSettings.image_api_key || '').trim(),
    image_model: String(aiSettings.image_model || '').trim(),
    image_strict_model_match: aiSettings.image_strict_model_match,
    timeout_seconds: Number(aiSettings.timeout_seconds || 60),
    apply_to_captcha: aiSettings.apply_to_captcha,
  });

  const loadAiSettings = async () => {
    setAiLoading(true);
    try {
      const response = await fetchAiGatewaySettings();
      const data = response?.data || {};
      setAiSettings({ ...defaultAiSettings, ...data, api_key: '', image_api_key: '' });
      setAiStatus({
        type: data?.configured ? 'success' : 'error',
        text: data?.configured ? `AI 接口已配置：${data.text_model || '文本模型'}` : 'AI 接口未完整配置',
      });
    } catch (error: any) {
      setAiStatus({ type: 'error', text: normalizeApiErrorMessage(error, 'AI 接口配置加载失败') });
    } finally {
      setAiLoading(false);
    }
  };

  const saveAiSettings = async () => {
    setAiSaving(true);
    setAiStatus({ type: 'info', text: '正在保存 AI 接口' });
    try {
      const response = await saveAiGatewaySettings(aiPayload());
      const data = response?.data || {};
      setAiSettings({ ...defaultAiSettings, ...data, api_key: '', image_api_key: '' });
      setAiStatus({
        type: response?.success ? 'success' : 'error',
        text: response?.message || (response?.success ? 'AI 接口已保存' : 'AI 接口保存失败'),
      });
    } catch (error: any) {
      setAiStatus({ type: 'error', text: normalizeApiErrorMessage(error, 'AI 接口保存失败') });
    } finally {
      setAiSaving(false);
    }
  };

  const testAiSettings = async () => {
    setAiTesting(true);
    setAiStatus({ type: 'info', text: '正在测试 AI 接口' });
    try {
      const response = await testAiGatewaySettings(aiPayload());
      const data = response?.data || {};
      setAiSettings((prev) => ({
        ...prev,
        ...data,
        api_key: prev.api_key,
        image_api_key: prev.image_api_key,
      }));
      setAiStatus({
        type: response?.success ? 'success' : 'error',
        text: response?.message || (response?.success ? 'AI 接口可用' : 'AI 接口不可用'),
      });
    } catch (error: any) {
      setAiStatus({ type: 'error', text: normalizeApiErrorMessage(error, 'AI 接口测试失败') });
    } finally {
      setAiTesting(false);
    }
  };

  useEffect(() => {
    void loadAiSettings();
  }, []);

  const busy = aiLoading || aiTesting || aiSaving;

  return (
    <div className="min-h-full bg-slate-50">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4">
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.22em] text-blue-600">
              <Settings2 className="h-3.5 w-3.5" />
              系统设置
            </div>
            <h2 className="truncate text-lg font-black tracking-tight text-slate-950">全站能力配置</h2>
            <div className="mt-0.5 text-[11px] font-semibold leading-5 text-slate-500">
              统一维护跨页面共用的接口与模型能力
            </div>
          </div>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-black text-slate-900">
                <KeyRound className="h-4 w-4 text-blue-600" />
                全站 AI 接口
              </div>
              <div className="mt-1 text-[11px] font-semibold leading-5 text-slate-500">
                评论预览、内容工坊文本、封面策略和验证码上游共用这一套配置
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-black',
                  aiStatus.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : aiStatus.type === 'error'
                      ? 'border-rose-200 bg-rose-50 text-rose-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600',
                )}
              >
                {aiStatus.type === 'success' ? <CheckCircle2 className="h-3.5 w-3.5" /> : aiStatus.type === 'error' ? <XCircle className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                {aiStatus.text}
              </span>
              <button
                type="button"
                onClick={testAiSettings}
                disabled={busy}
                className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-black text-slate-600 transition hover:border-blue-200 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {aiTesting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                测试接口
              </button>
              <button
                type="button"
                onClick={saveAiSettings}
                disabled={busy}
                className="flex h-9 items-center gap-2 rounded-lg bg-slate-900 px-3 text-xs font-black text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {aiSaving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                保存接口
              </button>
            </div>
          </div>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Base URL" value={aiSettings.base_url} disabled={aiLoading} placeholder="https://366678.xyz/v1" onChange={(value) => updateAiSettings({ base_url: value })} />
              <Field label="API Key" type="password" value={aiSettings.api_key} disabled={aiLoading} placeholder={aiSettings.api_key_set ? `已保存：${aiSettings.api_key_preview}` : '粘贴新的 API Key'} onChange={(value) => updateAiSettings({ api_key: value })} />
              <Field label="文本模型" value={aiSettings.text_model} disabled={aiLoading} placeholder="gpt-5.4-mini" onChange={(value) => updateAiSettings({ text_model: value })} />
              <Field label="超时" type="number" value={aiSettings.timeout_seconds} disabled={aiLoading} placeholder="60" onChange={(value) => updateAiSettings({ timeout_seconds: Number(value || 60) })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="图片 Base URL" value={aiSettings.image_base_url} disabled={aiLoading} placeholder="留空默认同 Base URL" onChange={(value) => updateAiSettings({ image_base_url: value })} />
              <Field label="图片 API Key" type="password" value={aiSettings.image_api_key} disabled={aiLoading} placeholder={aiSettings.image_api_key_set ? `已保存：${aiSettings.image_api_key_preview}` : '留空默认同 API Key'} onChange={(value) => updateAiSettings({ image_api_key: value })} />
              <Field label="图片模型" value={aiSettings.image_model} disabled={aiLoading} placeholder="gpt-image-2" onChange={(value) => updateAiSettings({ image_model: value })} />
              <div className="grid grid-cols-2 gap-2">
                <ToggleButton active={aiSettings.apply_to_captcha} label="同步验证码" icon={CheckCircle2} disabled={aiLoading} onClick={() => updateAiSettings({ apply_to_captcha: !aiSettings.apply_to_captcha })} />
                <ToggleButton active={aiSettings.image_strict_model_match} label="图片模型严格" icon={ShieldCheck} disabled={aiLoading} onClick={() => updateAiSettings({ image_strict_model_match: !aiSettings.image_strict_model_match })} />
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
