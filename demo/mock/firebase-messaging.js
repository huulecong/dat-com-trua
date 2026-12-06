// Demo: không có thông báo đẩy
export async function isSupported() { return false; }
export function getMessaging() { return {}; }
export async function getToken() { throw Object.assign(new Error("Demo không hỗ trợ thông báo đẩy"), { code: "unsupported" }); }
