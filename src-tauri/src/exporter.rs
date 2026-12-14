use crate::models::{ActivityItem, DateDriveRecord, ExportRequest, ExportResult};
use crate::storage::{date_evidence_folder, indonesian_month_name, scan_date_folder};
use chrono::{Local, NaiveDate};
use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, Url, Workbook};
use std::collections::{HashMap, HashSet};
use std::path::Path;

fn format_id_date(date_str: &str) -> String {
    if let Ok(d) = NaiveDate::parse_from_str(date_str, "%Y-%m-%d") {
        let day = d.format("%d").to_string();
        let month_num: u32 = d.format("%m").to_string().parse().unwrap_or(1);
        let year = d.format("%Y").to_string();
        format!("{} {} {}", day, indonesian_month_name(month_num), year)
    } else {
        date_str.to_string()
    }
}

pub fn export_performance_excel(
    activities: &[ActivityItem],
    evidence_root: &Path,
    drive_links: &HashMap<String, DateDriveRecord>,
    req: &ExportRequest,
) -> Result<ExportResult, String> {
    let mut filtered: Vec<&ActivityItem> = activities
        .iter()
        .filter(|a| a.date.as_str() >= req.start_date.as_str() && a.date.as_str() <= req.end_date.as_str())
        .filter(|a| {
            if let Some(team) = &req.team {
                if !team.trim().is_empty() && team != "ALL" {
                    return a.team.eq_ignore_ascii_case(team);
                }
            }
            true
        })
        .filter(|a| {
            if let Some(q) = &req.search {
                let q_low = q.trim().to_lowercase();
                if !q_low.is_empty() {
                    return a.title.to_lowercase().contains(&q_low)
                        || a.description.to_lowercase().contains(&q_low)
                        || a.team.to_lowercase().contains(&q_low);
                }
            }
            true
        })
        .collect();

    filtered.sort_by(|a, b| a.date.cmp(&b.date).then_with(|| a.created_at.cmp(&b.created_at)));

    let mut workbook = Workbook::new();
    let sheet = workbook.add_worksheet();
    sheet
        .set_name("Laporan Kinerja")
        .map_err(|e| format!("Gagal membuat worksheet: {e}"))?;

    // Formats
    let title_fmt = Format::new()
        .set_bold()
        .set_font_size(14)
        .set_font_color(Color::White)
        .set_background_color(Color::RGB(0x0F172A))
        .set_align(FormatAlign::VerticalCenter);

    let subtitle_fmt = Format::new()
        .set_font_size(10)
        .set_font_color(Color::RGB(0x475569))
        .set_background_color(Color::RGB(0xF1F5F9))
        .set_align(FormatAlign::VerticalCenter);

    let header_fmt = Format::new()
        .set_bold()
        .set_font_size(10.5)
        .set_font_color(Color::White)
        .set_background_color(Color::RGB(0x0E7490))
        .set_align(FormatAlign::Center)
        .set_align(FormatAlign::VerticalCenter)
        .set_border(FormatBorder::Thin)
        .set_border_color(Color::RGB(0xCBD5E1));

    let make_cell_fmt = |zebra: bool, align: FormatAlign| -> Format {
        let mut f = Format::new()
            .set_font_size(10)
            .set_text_wrap()
            .set_align(align)
            .set_align(FormatAlign::Top)
            .set_border(FormatBorder::Thin)
            .set_border_color(Color::RGB(0xE2E8F0));
        if zebra {
            f = f.set_background_color(Color::RGB(0xF8FAFC));
        }
        f
    };

    let link_fmt_even = Format::new()
        .set_font_size(10)
        .set_font_color(Color::RGB(0x0284C7))
        .set_underline(rust_xlsxwriter::FormatUnderline::Single)
        .set_align(FormatAlign::Center)
        .set_align(FormatAlign::Top)
        .set_border(FormatBorder::Thin)
        .set_border_color(Color::RGB(0xE2E8F0));

    let link_fmt_odd = link_fmt_even
        .clone()
        .set_background_color(Color::RGB(0xF8FAFC));

    let footer_fmt = Format::new()
        .set_bold()
        .set_font_size(10)
        .set_background_color(Color::RGB(0xE0F2FE))
        .set_border(FormatBorder::Thin)
        .set_border_color(Color::RGB(0x94A3B8))
        .set_align(FormatAlign::VerticalCenter);

    // Title Banner
    sheet.set_row_height(0, 30).ok();
    sheet
        .merge_range(0, 0, 0, 6, "  LAPORAN PELAKSANAAN KINERJA HARIAN", &title_fmt)
        .map_err(|e| format!("Gagal menulis judul: {e}"))?;

    let team_label = req
        .team
        .as_deref()
        .filter(|t| !t.trim().is_empty() && *t != "ALL")
        .unwrap_or("Semua Tim");
    let subtitle = format!(
        "  Periode: {} s.d. {}   |   Tim: {}   |   Diekspor: {}",
        format_id_date(&req.start_date),
        format_id_date(&req.end_date),
        team_label,
        Local::now().format("%d/%m/%Y %H:%M")
    );
    sheet.set_row_height(1, 22).ok();
    sheet
        .merge_range(1, 0, 1, 6, &subtitle, &subtitle_fmt)
        .map_err(|e| format!("Gagal menulis subjudul: {e}"))?;

    // Header Row (Row 3 -> index 3)
    sheet.set_row_height(3, 26).ok();
    let headers = [
        "No",
        "Tanggal",
        "Nama Kegiatan",
        "Tim Kegiatan",
        "Deskripsi Kegiatan",
        "Bukti Dukung (File)",
        "Folder Bukti",
    ];
    for (col, title) in headers.iter().enumerate() {
        sheet
            .write_string_with_format(3, col as u16, *title, &header_fmt)
            .map_err(|e| format!("Gagal menulis header: {e}"))?;
    }

    // Column widths
    sheet.set_column_width(0, 6).ok();
    sheet.set_column_width(1, 18).ok();
    sheet.set_column_width(2, 30).ok();
    sheet.set_column_width(3, 22).ok();
    sheet.set_column_width(4, 46).ok();
    sheet.set_column_width(5, 30).ok();
    sheet.set_column_width(6, 18).ok();

    let mut active_days = HashSet::new();
    let mut row_idx: u32 = 4;

    for (idx, item) in filtered.iter().enumerate() {
        active_days.insert(item.date.clone());
        let zebra = idx % 2 == 1;

        let center_fmt = make_cell_fmt(zebra, FormatAlign::Center);
        let left_fmt = make_cell_fmt(zebra, FormatAlign::Left);

        // Merge explicitly attached files with files discovered in the date's evidence folder
        let folder_info = scan_date_folder(evidence_root, &item.date).ok();
        let mut evidence_names: Vec<String> = item.evidence_files.clone();
        if let Some(info) = &folder_info {
            for f in &info.files {
                if !evidence_names.iter().any(|n| n.eq_ignore_ascii_case(&f.name)) {
                    evidence_names.push(f.name.clone());
                }
            }
        }
        let evidence_text = if evidence_names.is_empty() {
            "-".to_string()
        } else {
            evidence_names
                .iter()
                .map(|n| format!("• {n}"))
                .collect::<Vec<_>>()
                .join("\n")
        };

        sheet
            .write_number_with_format(row_idx, 0, (idx + 1) as f64, &center_fmt)
            .map_err(|e| format!("Gagal menulis nomor: {e}"))?;
        sheet
            .write_string_with_format(row_idx, 1, &format_id_date(&item.date), &center_fmt)
            .map_err(|e| format!("Gagal menulis tanggal: {e}"))?;
        sheet
            .write_string_with_format(row_idx, 2, &item.title, &left_fmt)
            .map_err(|e| format!("Gagal menulis kegiatan: {e}"))?;
        sheet
            .write_string_with_format(row_idx, 3, &item.team, &left_fmt)
            .map_err(|e| format!("Gagal menulis tim: {e}"))?;
        sheet
            .write_string_with_format(row_idx, 4, &item.description, &left_fmt)
            .map_err(|e| format!("Gagal menulis deskripsi: {e}"))?;
        sheet
            .write_string_with_format(row_idx, 5, &evidence_text, &left_fmt)
            .map_err(|e| format!("Gagal menulis bukti dukung: {e}"))?;

        let link_fmt = if zebra { &link_fmt_odd } else { &link_fmt_even };
        if let Some(drive_rec) = drive_links.get(&item.date).filter(|r| !r.folder_url.is_empty()) {
            let url = Url::new(&drive_rec.folder_url).set_text("Buka Google Drive");
            let _ = sheet.write_url_with_format(row_idx, 6, url, link_fmt);
        } else if let Ok(folder_path) = date_evidence_folder(evidence_root, &item.date) {
            let folder_str = folder_path.to_string_lossy().replace('\\', "/");
            let file_url = format!("file:///{}", folder_str.trim_start_matches('/'));
            let url = Url::new(&file_url).set_text("Buka Folder Lokal");
            let _ = sheet.write_url_with_format(row_idx, 6, url, link_fmt);
        } else {
            let _ = sheet.write_string_with_format(row_idx, 6, "-", &center_fmt);
        }

        row_idx += 1;
    }

    // Summary Footer
    sheet.set_row_height(row_idx, 24).ok();
    let summary_text = format!(
        "  Total: {} kegiatan tercatat dalam {} hari aktif",
        filtered.len(),
        active_days.len()
    );
    sheet
        .merge_range(row_idx, 0, row_idx, 6, &summary_text, &footer_fmt)
        .map_err(|e| format!("Gagal menulis ringkasan: {e}"))?;

    // Ensure output parent dir exists
    let out_path = Path::new(&req.output_path);
    if let Some(parent) = out_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }

    workbook
        .save(out_path)
        .map_err(|e| format!("Gagal menyimpan file Excel: {e}"))?;

    Ok(ExportResult {
        output_path: req.output_path.clone(),
        total_rows: filtered.len(),
        active_days: active_days.len(),
    })
}
