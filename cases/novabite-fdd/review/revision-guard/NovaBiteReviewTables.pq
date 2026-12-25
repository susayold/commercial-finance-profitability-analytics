// Paste as a blank query named NovaBiteReviewTables in an isolated candidate PBIP.
// This function loads exactly ONE output from bi_adapter.py; do not use Folder.Files.
(reviewedAdapterPath as text, expectedReceiptId as text) as record =>
let
    Source = Json.Document(File.Contents(reviewedAdapterPath)),
    Data = if Source[schema] = "novabite.review-bi.v1" then Source else error "Unexpected adapter schema",
    Headers = Table.TransformColumnTypes(Table.FromRecords(Data[receipt_headers]), {
        {"receipt_id", type text}, {"snapshot_id", type text}, {"workbook_sha256", type text},
        {"exported_utc", type datetimezone}, {"units", type text}, {"gate_status", type text},
        {"inventory", type number}, {"modeled_price", type number}, {"true_up", type number},
        {"open_count", Int64.Type}, {"payment_authorized", type logical}, {"source_basis", type text}
    }, "en-US"),
    Lines = Table.TransformColumnTypes(Table.FromRecords(Data[signoff_lines]), {
        {"receipt_id", type text}, {"signoff_row", Int64.Type}, {"item", type text},
        {"line_status", type text}, {"source_revision", type text},
        {"current_key_sha256", type text}, {"reviewed_key_sha256", type text}
    }, "en-US"),
    H = if Table.RowCount(Headers) = 1 then Headers{0} else error "Expected exactly one header",
    L = Table.Sort(Lines, {{"signoff_row", Order.Ascending}}),
    Good = H[receipt_id] = expectedReceiptId and H[units] = "VND million" and H[payment_authorized] = false
        and List.Contains({"HOLD","REVIEW"}, H[gate_status]) and Table.RowCount(L) = 7
        and L[signoff_row] = {5..11} and List.AllTrue(List.Transform(L[receipt_id], each _ = expectedReceiptId))
        and List.AllTrue(List.Transform(L[line_status], each List.Contains({"OK","OPEN"}, _)))
        and H[open_count] = List.Count(List.Select(L[line_status], each _ = "OPEN"))
        and (H[gate_status] <> "REVIEW" or H[open_count] = 0)
in
    if Good then [ReceiptHeaders=Headers, SignoffLines=L] else error "Receipt identity or gate mismatch"
