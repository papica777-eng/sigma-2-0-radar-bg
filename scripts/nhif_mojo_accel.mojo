"""NAsvetlo Pillar 9 — Native Mojo 1.1.0 Healthcare & Procurement Acceleration Engine.

CLI: nhif_mojo_accel <mojo_in_dir> <mojo_out_dir>
Processes pre-flattened UTF-8 TSV streams:
  - drugs_raw.tsv        -> drugs_summary.tsv, drug_anomalies.tsv
  - pathways_raw.tsv     -> pathways_summary.tsv
  - contracts_clean.tsv  -> zop_authorities.tsv, zop_contractors.tsv, zop_hospital_edges.tsv
  - nzis_raw.tsv         -> nzis_outpatient.tsv
  - pediatric_clean.tsv  -> pediatric_summary.tsv
  - mojo_totals.tsv      -> invariant sums for Python cross-checking
"""
from std.collections import Dict, List
from std.sys import argv

comptime BGN_PER_EUR: Float64 = 1.95583


def parse_f64(s: String) -> Float64:
    var t = String(s.strip())
    if t.byte_length() == 0:
        return 0.0
    try:
        return Float64(t)
    except:
        return 0.0


def parse_int(s: String) -> Int:
    var t = String(s.strip())
    if t.byte_length() == 0:
        return 0
    try:
        return Int(t)
    except:
        try:
            return Int(Float64(t))
        except:
            return 0


def round2(x: Float64) -> Float64:
    if x >= 0.0:
        return Float64(Int(x * 100.0 + 0.5)) / 100.0
    return -Float64(Int(-x * 100.0 + 0.5)) / 100.0


def round1(x: Float64) -> Float64:
    if x >= 0.0:
        return Float64(Int(x * 10.0 + 0.5)) / 10.0
    return -Float64(Int(-x * 10.0 + 0.5)) / 10.0


def parse_kp_base_num(s: String) -> Int:
    """Extract leading integer KP number before '.' or suffix letters (e.g. P006.1 -> 6)."""
    var bs = s.as_bytes()
    var n = len(bs)
    var i: Int = 0
    while i < n and not (bs[i] >= 48 and bs[i] <= 57):
        i += 1
    if i >= n:
        return -1
    var val: Int = 0
    while i < n and bs[i] >= 48 and bs[i] <= 57:
        val = val * 10 + Int(bs[i] - 48)
        i += 1
    return val


def process_drugs(
    in_path: String,
    out_summary: String,
    out_anoms: String,
) raises -> Tuple[Int, Float64, Int]:
    var text: String
    with open(in_path, "r") as f:
        text = f.read()

    # Hospital-level accumulators indexed by integer slot
    var rcz_to_idx = Dict[String, Int]()
    var rcz_list = List[String]()
    var hname_list = List[String]()
    var spend_list = List[Float64]()
    var packs_list = List[Float64]()
    var pat_list = List[Int]()
    var rows_list = List[Int]()

    # (rcz|code) accumulators
    var rc_to_idx = Dict[String, Int]()
    var rc_rcz_idx = List[Int]()
    var rc_code = List[String]()
    var rc_spend = List[Float64]()
    var rc_packs = List[Float64]()

    # Code metadata
    var code_meta = Dict[String, String]()  # code -> inn\tbrand\tdose

    var total_rows: Int = 0
    var total_spend_bgn: Float64 = 0.0

    var lines = text.split("\n")
    for li in range(len(lines)):
        var line = String(lines[li].strip("\r"))
        if line.byte_length() == 0:
            continue
        var cols = line.split("\t")
        if len(cols) < 9:
            continue
        var rcz = String(cols[0])
        var hname = String(cols[1])
        var code = String(cols[2])
        var inn = String(cols[3])
        var brand = String(cols[4])
        var dose = String(cols[5])
        var patients = parse_int(String(cols[6]))
        var packs = parse_f64(String(cols[7]))
        var spend = parse_f64(String(cols[8]))
        if spend <= 0.0 or rcz.byte_length() < 6 or hname.byte_length() == 0:
            continue

        total_rows += 1
        total_spend_bgn += spend

        var hidx = rcz_to_idx.get(rcz, -1)
        if hidx < 0:
            hidx = len(rcz_list)
            rcz_to_idx[rcz] = hidx
            rcz_list.append(rcz)
            hname_list.append(hname)
            spend_list.append(spend)
            packs_list.append(packs)
            pat_list.append(patients)
            rows_list.append(1)
        else:
            if hname.byte_length() > hname_list[hidx].byte_length():
                hname_list[hidx] = hname
            spend_list[hidx] += spend
            packs_list[hidx] += packs
            pat_list[hidx] += patients
            rows_list[hidx] += 1

        if code.byte_length() > 0 and packs > 0.0:
            var rckey = rcz + "|" + code
            var rci = rc_to_idx.get(rckey, -1)
            if rci < 0:
                rci = len(rc_rcz_idx)
                rc_to_idx[rckey] = rci
                rc_rcz_idx.append(hidx)
                rc_code.append(code)
                rc_spend.append(spend)
                rc_packs.append(packs)
            else:
                rc_spend[rci] += spend
                rc_packs[rci] += packs
            if code not in code_meta:
                code_meta[code] = inn + "\t" + brand + "\t" + dose

    # Write drugs_summary.tsv
    var sum_out = String("")
    for i in range(len(rcz_list)):
        sum_out += (
            rcz_list[i]
            + "\t"
            + hname_list[i]
            + "\t"
            + String(spend_list[i])
            + "\t"
            + String(packs_list[i])
            + "\t"
            + String(pat_list[i])
            + "\t"
            + String(rows_list[i])
            + "\n"
        )
    with open(out_summary, "w") as f:
        f.write(sum_out)

    # Group eligible (rcz, code) entries by nhif_code for median price computation
    var code_to_group = Dict[String, Int]()
    var group_codes = List[String]()
    var group_entries = List[List[Int]]()  # list of rc indices per code

    for rci in range(len(rc_rcz_idx)):
        if rc_packs[rci] >= 2.0 and rc_spend[rci] >= 200.0:
            var c = rc_code[rci]
            var gi = code_to_group.get(c, -1)
            if gi < 0:
                gi = len(group_codes)
                code_to_group[c] = gi
                group_codes.append(c)
                var lst = List[Int]()
                lst.append(rci)
                group_entries.append(lst^)
            else:
                group_entries[gi].append(rci)

    var anom_out = String("")
    var anom_count: Int = 0

    for gi in range(len(group_codes)):
        var cnt = len(group_entries[gi])
        if cnt < 5:
            continue
        var code = group_codes[gi]
        var prices = List[Float64](capacity=cnt)
        for j in range(cnt):
            var rci = group_entries[gi][j]
            var u_eur = (rc_spend[rci] / rc_packs[rci]) / BGN_PER_EUR
            prices.append(u_eur)
        sort(prices)
        var med: Float64
        if cnt % 2 == 1:
            med = prices[cnt // 2]
        else:
            med = 0.5 * (prices[cnt // 2 - 1] + prices[cnt // 2])
        if med <= 1.0:
            continue

        var meta = code_meta.get(code, "\t\t")
        for j in range(cnt):
            var rci = group_entries[gi][j]
            var spend_eur = rc_spend[rci] / BGN_PER_EUR
            var u_eur = (rc_spend[rci] / rc_packs[rci]) / BGN_PER_EUR
            var ratio = u_eur / med
            if ratio >= 2.0 and spend_eur >= 5000.0:
                var hidx = rc_rcz_idx[rci]
                var tier = String("5x-8x+") if ratio >= 5.0 else String("2x-5x")
                var excess = (u_eur - med) * rc_packs[rci]
                anom_count += 1
                anom_out += (
                    rcz_list[hidx]
                    + "\t"
                    + hname_list[hidx]
                    + "\t"
                    + code
                    + "\t"
                    + meta
                    + "\t"
                    + String(round2(u_eur))
                    + "\t"
                    + String(round2(med))
                    + "\t"
                    + String(round2(ratio))
                    + "\t"
                    + tier
                    + "\t"
                    + String(round1(rc_packs[rci]))
                    + "\t"
                    + String(round2(spend_eur))
                    + "\t"
                    + String(round2(excess))
                    + "\n"
                )

    with open(out_anoms, "w") as f:
        f.write(anom_out)

    return (total_rows, total_spend_bgn / BGN_PER_EUR, anom_count)


def process_pathways(in_path: String, out_path: String) raises -> Tuple[Int, Int]:
    var text: String
    with open(in_path, "r") as f:
        text = f.read()

    var key_to_idx = Dict[String, Int]()
    var norm_keys = List[String]()
    var rzoks = List[String]()
    var hnames = List[String]()
    var tot_cases = List[Int]()
    var kp6_list = List[Int]()
    var kp7_list = List[Int]()
    var kp39_w = List[Int]()
    var kp39_s = List[Int]()
    var kp136_list = List[Int]()

    # Track (hidx|kp_code) counts for topKpCode
    var hkp_to_idx = Dict[String, Int]()
    var hkp_hidx = List[Int]()
    var hkp_code = List[String]()
    var hkp_cnt = List[Int]()

    var total_rows: Int = 0
    var total_cases: Int = 0

    var lines = text.split("\n")
    for li in range(len(lines)):
        var line = String(lines[li].strip("\r"))
        if line.byte_length() == 0:
            continue
        var cols = line.split("\t")
        if len(cols) < 6:
            continue
        var month = parse_int(String(cols[0]))
        var rzok = String(cols[1])
        var norm_key = String(cols[2])
        var hname = String(cols[3])
        var kp = String(cols[4])
        var cases = parse_int(String(cols[5]))
        if hname.byte_length() == 0 or norm_key.byte_length() == 0 or cases <= 0:
            continue

        total_rows += 1
        total_cases += cases

        var hi = key_to_idx.get(norm_key, -1)
        if hi < 0:
            hi = len(norm_keys)
            key_to_idx[norm_key] = hi
            norm_keys.append(norm_key)
            rzoks.append(rzok)
            hnames.append(hname)
            tot_cases.append(cases)
            kp6_list.append(0)
            kp7_list.append(0)
            kp39_w.append(0)
            kp39_s.append(0)
            kp136_list.append(0)
        else:
            if hname.byte_length() > hnames[hi].byte_length():
                hnames[hi] = hname
            if rzoks[hi].byte_length() == 0:
                rzoks[hi] = rzok
            tot_cases[hi] += cases

        var hkp_k = String(hi) + "|" + kp
        var ki = hkp_to_idx.get(hkp_k, -1)
        if ki < 0:
            ki = len(hkp_hidx)
            hkp_to_idx[hkp_k] = ki
            hkp_hidx.append(hi)
            hkp_code.append(kp)
            hkp_cnt.append(cases)
        else:
            hkp_cnt[ki] += cases

        var is_kp = (
            kp.startswith("P")
            or kp.startswith("Р")
            or kp.startswith("КП")
            or kp.startswith("KP")
            or (kp.byte_length() > 0 and kp.as_bytes()[0] >= 48 and kp.as_bytes()[0] <= 57)
        )
        if is_kp:
            var kp_num = parse_kp_base_num(kp)
            if kp_num == 39:
                if month == 1 or month == 2 or month == 11 or month == 12:
                    kp39_w[hi] += cases
                elif month == 6 or month == 7 or month == 8 or month == 9:
                    kp39_s[hi] += cases
            elif kp_num == 6:
                kp6_list[hi] += cases
            elif kp_num == 7:
                kp7_list[hi] += cases
            elif kp_num == 136:
                kp136_list[hi] += cases

    var n_hosp = len(norm_keys)
    var top_kp = List[String](length=n_hosp, fill=String(""))
    var top_kp_c = List[Int](length=n_hosp, fill=0)
    for ki in range(len(hkp_hidx)):
        var hi = hkp_hidx[ki]
        var c = hkp_cnt[ki]
        if c > top_kp_c[hi]:
            top_kp_c[hi] = c
            top_kp[hi] = hkp_code[ki]

    var out = String("")
    for hi in range(n_hosp):
        out += (
            norm_keys[hi]
            + "\t"
            + rzoks[hi]
            + "\t"
            + hnames[hi]
            + "\t"
            + String(tot_cases[hi])
            + "\t"
            + String(kp6_list[hi])
            + "\t"
            + String(kp7_list[hi])
            + "\t"
            + String(kp39_w[hi])
            + "\t"
            + String(kp39_s[hi])
            + "\t"
            + String(kp136_list[hi])
            + "\t"
            + top_kp[hi]
            + "\t"
            + String(top_kp_c[hi])
            + "\n"
        )
    with open(out_path, "w") as f:
        f.write(out)

    return (total_rows, total_cases)


def process_contracts(
    in_path: String,
    hosp_eiks_path: String,
    out_auth: String,
    out_contr: String,
    out_edges: String,
) raises -> Tuple[Int, Float64]:
    var heik_text: String
    with open(hosp_eiks_path, "r") as f:
        heik_text = f.read()
    var hosp_eiks = Dict[String, Int]()
    var hlines = heik_text.split("\n")
    for i in range(len(hlines)):
        var e = String(hlines[i].strip())
        if e.byte_length() == 9:
            hosp_eiks[e] = 1

    var text: String
    with open(in_path, "r") as f:
        text = f.read()

    # Authority rollups (only for hospital authorities)
    var a_idx = Dict[String, Int]()
    var a_eik = List[String]()
    var a_name = List[String]()
    var a_eur = List[Float64]()
    var a_cnt = List[Int]()
    var a_known = List[Int]()
    var a_single = List[Int]()

    # Contractor rollups (for hospital contractors)
    var c_idx = Dict[String, Int]()
    var c_eik = List[String]()
    var c_name = List[String]()
    var c_eur = List[Float64]()
    var c_cnt = List[Int]()
    var c_known = List[Int]()
    var c_single = List[Int]()

    # Edge rollups (aeik|ceik where aeik in hosp_eiks)
    var e_idx = Dict[String, Int]()
    var e_aeik = List[String]()
    var e_ceik = List[String]()
    var e_cname = List[String]()
    var e_eur = List[Float64]()
    var e_cnt = List[Int]()
    var e_single = List[Int]()

    var total_rows: Int = 0
    var total_eur: Float64 = 0.0

    var lines = text.split("\n")
    for li in range(len(lines)):
        var line = String(lines[li].strip("\r"))
        if line.byte_length() == 0:
            continue
        var cols = line.split("\t")
        if len(cols) < 7:
            continue
        var aeik = String(cols[0])
        var aname = String(cols[1])
        var ceik = String(cols[2])
        var cname = String(cols[3])
        var val = parse_f64(String(cols[4]))
        var known = parse_int(String(cols[5]))
        var single = parse_int(String(cols[6]))

        total_rows += 1
        total_eur += val

        if aeik.byte_length() == 9 and aeik in hosp_eiks:
            var ai = a_idx.get(aeik, -1)
            if ai < 0:
                ai = len(a_eik)
                a_idx[aeik] = ai
                a_eik.append(aeik)
                a_name.append(aname)
                a_eur.append(val)
                a_cnt.append(1)
                a_known.append(known)
                a_single.append(single)
            else:
                if aname.byte_length() > a_name[ai].byte_length():
                    a_name[ai] = aname
                a_eur[ai] += val
                a_cnt[ai] += 1
                a_known[ai] += known
                a_single[ai] += single

            if ceik.byte_length() == 9:
                var ek = aeik + "|" + ceik
                var ei = e_idx.get(ek, -1)
                if ei < 0:
                    ei = len(e_aeik)
                    e_idx[ek] = ei
                    e_aeik.append(aeik)
                    e_ceik.append(ceik)
                    e_cname.append(cname)
                    e_eur.append(val)
                    e_cnt.append(1)
                    e_single.append(single)
                else:
                    if cname.byte_length() > e_cname[ei].byte_length():
                        e_cname[ei] = cname
                    e_eur[ei] += val
                    e_cnt[ei] += 1
                    e_single[ei] += single

        if ceik.byte_length() == 9 and ceik in hosp_eiks:
            var ci = c_idx.get(ceik, -1)
            if ci < 0:
                ci = len(c_eik)
                c_idx[ceik] = ci
                c_eik.append(ceik)
                c_name.append(cname)
                c_eur.append(val)
                c_cnt.append(1)
                c_known.append(known)
                c_single.append(single)
            else:
                if cname.byte_length() > c_name[ci].byte_length():
                    c_name[ci] = cname
                c_eur[ci] += val
                c_cnt[ci] += 1
                c_known[ci] += known
                c_single[ci] += single

    var auth_out = String("")
    for i in range(len(a_eik)):
        auth_out += (
            a_eik[i] + "\t" + a_name[i] + "\t" + String(round2(a_eur[i]))
            + "\t" + String(a_cnt[i]) + "\t" + String(a_known[i]) + "\t" + String(a_single[i]) + "\n"
        )
    with open(out_auth, "w") as f:
        f.write(auth_out)

    var contr_out = String("")
    for i in range(len(c_eik)):
        contr_out += (
            c_eik[i] + "\t" + c_name[i] + "\t" + String(round2(c_eur[i]))
            + "\t" + String(c_cnt[i]) + "\t" + String(c_known[i]) + "\t" + String(c_single[i]) + "\n"
        )
    with open(out_contr, "w") as f:
        f.write(contr_out)

    var edges_out = String("")
    for i in range(len(e_aeik)):
        edges_out += (
            e_aeik[i] + "\t" + e_ceik[i] + "\t" + e_cname[i] + "\t"
            + String(round2(e_eur[i])) + "\t" + String(e_cnt[i]) + "\t" + String(e_single[i]) + "\n"
        )
    with open(out_edges, "w") as f:
        f.write(edges_out)

    return (total_rows, total_eur)


def process_nzis(in_path: String, out_path: String) raises -> Int:
    var text: String
    with open(in_path, "r") as f:
        text = f.read()

    var r_idx = Dict[String, Int]()
    var rcz_list = List[String]()
    var u18_list = List[Int]()
    var p18_list = List[Int]()
    var nhif_list = List[Int]()
    var self_list = List[Int]()
    var total_exams: Int = 0

    var lines = text.split("\n")
    for li in range(len(lines)):
        var line = String(lines[li].strip("\r"))
        if line.byte_length() == 0:
            continue
        var cols = line.split("\t")
        if len(cols) < 4:
            continue
        var rcz = String(cols[0])
        var is_nhif = parse_int(String(cols[1]))
        var u18 = parse_int(String(cols[2]))
        var p18 = parse_int(String(cols[3]))
        var row_tot = u18 + p18
        if rcz.byte_length() < 6 or row_tot <= 0:
            continue
        total_exams += row_tot

        var ri = r_idx.get(rcz, -1)
        if ri < 0:
            ri = len(rcz_list)
            r_idx[rcz] = ri
            rcz_list.append(rcz)
            u18_list.append(u18)
            p18_list.append(p18)
            if is_nhif == 1:
                nhif_list.append(row_tot)
                self_list.append(0)
            else:
                nhif_list.append(0)
                self_list.append(row_tot)
        else:
            u18_list[ri] += u18
            p18_list[ri] += p18
            if is_nhif == 1:
                nhif_list[ri] += row_tot
            else:
                self_list[ri] += row_tot

    var out = String("")
    for i in range(len(rcz_list)):
        var tot = u18_list[i] + p18_list[i]
        out += (
            rcz_list[i] + "\t" + String(tot) + "\t" + String(u18_list[i])
            + "\t" + String(p18_list[i]) + "\t" + String(nhif_list[i]) + "\t" + String(self_list[i]) + "\n"
        )
    with open(out_path, "w") as f:
        f.write(out)

    return total_exams


def process_pediatric(in_path: String, out_path: String) raises -> Tuple[Int, Float64]:
    var text: String
    with open(in_path, "r") as f:
        text = f.read()

    var r_idx = Dict[String, Int]()
    var rcz_list = List[String]()
    var hnames = List[String]()
    var cases_list = List[Int]()
    var eur_list = List[Float64]()
    var total_cases: Int = 0
    var total_eur: Float64 = 0.0

    var lines = text.split("\n")
    for li in range(len(lines)):
        var line = String(lines[li].strip("\r"))
        if line.byte_length() == 0:
            continue
        var cols = line.split("\t")
        if len(cols) < 4:
            continue
        var rcz = String(cols[0])
        var hname = String(cols[1])
        var cases = parse_int(String(cols[2]))
        var eur = parse_f64(String(cols[3]))
        if rcz.byte_length() == 0 or cases <= 0:
            continue
        total_cases += cases
        total_eur += eur
        var ri = r_idx.get(rcz, -1)
        if ri < 0:
            ri = len(rcz_list)
            r_idx[rcz] = ri
            rcz_list.append(rcz)
            hnames.append(hname)
            cases_list.append(cases)
            eur_list.append(eur)
        else:
            if hname.byte_length() > hnames[ri].byte_length():
                hnames[ri] = hname
            cases_list[ri] += cases
            eur_list[ri] += eur

    var out = String("")
    for i in range(len(rcz_list)):
        out += rcz_list[i] + "\t" + hnames[i] + "\t" + String(cases_list[i]) + "\t" + String(round2(eur_list[i])) + "\n"
    with open(out_path, "w") as f:
        f.write(out)

    return (total_cases, total_eur)


def main() raises:
    var args = argv()
    if len(args) < 3:
        print("Usage: nhif_mojo_accel <mojo_in_dir> <mojo_out_dir>")
        return
    var in_dir = String(args[1])
    var out_dir = String(args[2])

    var drugs_res = process_drugs(
        in_dir + "/drugs_raw.tsv",
        out_dir + "/drugs_summary.tsv",
        out_dir + "/drug_anomalies.tsv",
    )
    var kp_res = process_pathways(
        in_dir + "/pathways_raw.tsv",
        out_dir + "/pathways_summary.tsv",
    )
    var zop_res = process_contracts(
        in_dir + "/contracts_clean.tsv",
        in_dir + "/hospital_eiks.tsv",
        out_dir + "/zop_authorities.tsv",
        out_dir + "/zop_contractors.tsv",
        out_dir + "/zop_hospital_edges.tsv",
    )
    var nzis_exams = process_nzis(
        in_dir + "/nzis_raw.tsv",
        out_dir + "/nzis_outpatient.tsv",
    )
    var ped_res = process_pediatric(
        in_dir + "/pediatric_clean.tsv",
        out_dir + "/pediatric_summary.tsv",
    )

    var totals = (
        "drug_rows\t" + String(drugs_res[0]) + "\n"
        + "drug_spend_eur\t" + String(round2(drugs_res[1])) + "\n"
        + "drug_anomalies\t" + String(drugs_res[2]) + "\n"
        + "kp_rows\t" + String(kp_res[0]) + "\n"
        + "kp_cases\t" + String(kp_res[1]) + "\n"
        + "contracts_rows\t" + String(zop_res[0]) + "\n"
        + "contracts_eur\t" + String(round2(zop_res[1])) + "\n"
        + "nzis_exams\t" + String(nzis_exams) + "\n"
        + "ped_cases\t" + String(ped_res[0]) + "\n"
        + "ped_eur\t" + String(round2(ped_res[1])) + "\n"
    )
    with open(out_dir + "/mojo_totals.tsv", "w") as f:
        f.write(totals)

    print(
        "[MOJO OK] drugs="
        + String(drugs_res[0])
        + " (€"
        + String(round2(drugs_res[1]))
        + ", anoms="
        + String(drugs_res[2])
        + ") | kp="
        + String(kp_res[1])
        + " | contracts="
        + String(zop_res[0])
        + " | nzis="
        + String(nzis_exams)
        + " | ped="
        + String(ped_res[0])
    )
