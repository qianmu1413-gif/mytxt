export const BRAND_NAME = '云阵'

export const BRAND_MONOGRAM_SVG = encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96" fill="none">
  <rect width="96" height="96" rx="24" fill="#101827"/>
  <rect x="20" y="24" width="34" height="8" rx="4" fill="#F8FAFC"/>
  <rect x="20" y="42" width="42" height="8" rx="4" fill="#E2E8F0"/>
  <rect x="20" y="60" width="30" height="8" rx="4" fill="#CBD5E1"/>
  <circle cx="67" cy="29" r="5" fill="#4F8CFF"/>
  <circle cx="71" cy="47" r="5" fill="#4F8CFF" fill-opacity="0.92"/>
  <circle cx="63" cy="65" r="5" fill="#4F8CFF" fill-opacity="0.82"/>
</svg>
`)

export const BRAND_ICON_URL = `data:image/svg+xml;charset=utf-8,${BRAND_MONOGRAM_SVG}`

export const buildBrandAvatar = (label = BRAND_NAME) => {
  const safeLabel = String(label || BRAND_NAME).trim().slice(0, 4) || BRAND_NAME
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96" fill="none">
      <rect width="96" height="96" rx="24" fill="#101827"/>
      <rect x="20" y="24" width="34" height="8" rx="4" fill="#F8FAFC"/>
      <rect x="20" y="42" width="42" height="8" rx="4" fill="#E2E8F0"/>
      <rect x="20" y="60" width="30" height="8" rx="4" fill="#CBD5E1"/>
      <circle cx="67" cy="29" r="5" fill="#4F8CFF"/>
      <circle cx="71" cy="47" r="5" fill="#4F8CFF" fill-opacity="0.92"/>
      <circle cx="63" cy="65" r="5" fill="#4F8CFF" fill-opacity="0.82"/>
      <text x="48" y="87" text-anchor="middle" fill="#94A3B8" font-family="Arial, sans-serif" font-size="10">${safeLabel}</text>
    </svg>
  `)}`
}
