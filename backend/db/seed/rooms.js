/**
 * Đọc bảng phòng từ markdown (`| Phòng | Sức chứa |`). Nếu file khai báo
 * "Tổng số phòng giữ lại: N" thì số dòng đọc được phải bằng N.
 */
export function parseRoomsFile(markdown) {
  const rooms = [];
  const seen = new Set();
  for (const line of markdown.split(/\r?\n/)) {
    const m = /^\|\s*([^|\s]+)\s*\|\s*(\d+)\s*\|\s*$/.exec(line);
    if (!m) continue; // tiêu đề, dòng phân cách `|---|---|`, văn bản khác
    const [, code, capacity] = m;
    if (seen.has(code)) throw new Error(`Mã phòng trùng trong file dữ liệu: ${code}`);
    seen.add(code);
    rooms.push({ code, capacity: Number(capacity) });
  }

  const declared = /Tổng số phòng giữ lại:\s*\**\s*(\d+)/.exec(markdown);
  if (declared && Number(declared[1]) !== rooms.length) {
    throw new Error(`File khai báo ${declared[1]} phòng nhưng đọc được ${rooms.length} dòng`);
  }
  return rooms;
}

/** Tòa và tầng suy ra từ mã phòng: `PMT_D201` → D tầng 2; `NĐH5.10` → NĐH tầng 5. */
export function deriveBuildingAndFloor(code) {
  const name = code.replace(/^PMT_/, '');
  const nd = /^(NĐH)(\d)\./.exec(name);
  if (nd) return { buildingCode: nd[1], floor: Number(nd[2]) };
  const m = /^([DEFG])(\d)/.exec(name);
  if (m) return { buildingCode: m[1], floor: Number(m[2]) };
  throw new Error(`Không suy ra được tòa và tầng từ mã phòng: ${code}`);
}
