(function () {
  "use strict";

  var state = {
    currentRoute: "dashboard",
    jobsPage: 1,
    jobsPageSize: 20,
    jobsFilter: { status: "", type: "" },
    devicesPage: 1,
    devicesPageSize: 20,
    refreshTimer: null,
  };

  var app = document.getElementById("app");

  function api(path) {
    return fetch("/api/v1" + path).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    });
  }

  function formatCurrency(cents) {
    return "$" + (cents / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function formatTime(minutes) {
    if (minutes < 60) return minutes.toFixed(1) + "m";
    var h = Math.floor(minutes / 60);
    var m = Math.round(minutes % 60);
    return h + "h " + m + "m";
  }

  function statusBadge(status) {
    return '<span class="badge badge-' + status + '">' + status + "</span>";
  }

  function timeAgo(iso) {
    if (!iso) return "—";
    var diff = Date.now() - new Date(iso).getTime();
    var mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return mins + "m ago";
    var hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + "h ago";
    var days = Math.floor(hrs / 24);
    return days + "d ago";
  }

  function barColor(index) {
    var colors = ["var(--accent)", "var(--info)", "var(--warning)", "var(--success)", "var(--danger)"];
    return colors[index % colors.length];
  }

  function loadingHtml() {
    return '<div class="loading">Loading</div>';
  }

  function errorHtml(msg) {
    return '<div class="error-message">' + msg + "</div>";
  }

  function nav() {
    var routes = [
      { id: "dashboard", icon: "\u25a6", label: "Dashboard" },
      { id: "jobs", icon: "\u2261", label: "Jobs" },
      { id: "devices", icon: "\u2318", label: "Devices" },
      { id: "reports", icon: "\u25a1", label: "Reports" },
    ];
    var links = routes
      .map(function (r) {
        var active = state.currentRoute === r.id ? " active" : "";
        return (
          '<a href="#/' +
          r.id +
          '" class="' +
          active +
          '"><span class="nav-icon">' +
          r.icon +
          "</span>" +
          r.label +
          "</a>"
        );
      })
      .join("");

    return (
      '<nav class="sidebar-nav">' + links + "</nav>"
    );
  }

  function layout(content) {
    return (
      '<div class="layout">' +
      '<aside class="sidebar">' +
      '<div class="sidebar-brand"><h1>Titan <span>Manager</span></h1></div>' +
      nav() +
      "</aside>" +
      '<main class="main-content">' +
      content +
      "</main>" +
      "</div>"
    );
  }

  function renderDashboard() {
    app.innerHTML = layout(loadingHtml());
    api("/dashboard")
      .then(function (data) {
        var html =
          '<div class="page-header"><h2>Dashboard</h2><p>Production overview</p></div>' +
          '<div class="stats-grid">' +
          statCard("Total Jobs", data.totalJobs, "") +
          statCard("Active Jobs", data.activeJobs, "info") +
          statCard("Completed Today", data.completedToday, "success") +
          statCard("Devices Online", data.devicesOnline + " / " + data.totalDevices, "accent") +
          statCard("Total Revenue", formatCurrency(data.totalRevenueCents), "success") +
          statCard("Avg Job Time", formatTime(data.avgJobTimeMinutes), "warning") +
          statCard("Completion Rate", data.completionRate + "%", "accent") +
          statCard("Ink Cost", formatCurrency(data.totalInkCostCents), "") +
          "</div>" +
          '<div class="card"><div class="card-header"><h3>Recent Jobs</h3></div><div class="card-body"><div class="table-container" id="recent-jobs-table"></div></div></div>';
        app.innerHTML = layout(html);
        return api("/jobs?page=1&pageSize=8");
      })
      .then(function (data) {
        var el = document.getElementById("recent-jobs-table");
        if (el) el.innerHTML = jobsTable(data.items);
      })
      .catch(function (err) {
        app.innerHTML = layout(errorHtml("Failed to load dashboard: " + err.message));
      });
  }

  function statCard(label, value, colorClass) {
    return (
      '<div class="stat-card"><div class="stat-label">' +
      label +
      '</div><div class="stat-value ' +
      colorClass +
      '">' +
      value +
      "</div></div>"
    );
  }

  function jobsTable(jobs) {
    if (!jobs || jobs.length === 0) return '<p style="color:var(--text-muted)">No jobs found.</p>';
    var rows = jobs
      .map(function (j) {
        return (
          "<tr>" +
          "<td>" +
          j.id.substring(0, 12) +
          "...</td>" +
          "<td>" +
          j.title +
          "</td>" +
          "<td>" +
          statusBadge(j.status) +
          "</td>" +
          "<td>" +
          j.type +
          "</td>" +
          "<td>" +
          j.priority +
          "</td>" +
          "<td>" +
          (j.cost ? formatCurrency(j.cost.totalCostCents) : "—") +
          "</td>" +
          "<td>" +
          timeAgo(j.updatedAt) +
          "</td>" +
          "</tr>"
        );
      })
      .join("");
    return (
      "<table><thead><tr><th>ID</th><th>Title</th><th>Status</th><th>Type</th><th>Priority</th><th>Cost</th><th>Updated</th></tr></thead><tbody>" +
      rows +
      "</tbody></table>"
    );
  }

  function renderJobs() {
    app.innerHTML = layout(loadingHtml());
    var q = "/jobs?page=" + state.jobsPage + "&pageSize=" + state.jobsPageSize;
    if (state.jobsFilter.status) q += "&status=" + state.jobsFilter.status;
    if (state.jobsFilter.type) q += "&type=" + state.jobsFilter.type;

    api(q)
      .then(function (data) {
        var options = ["draft", "queued", "preflight", "ripping", "printing", "cutting", "completed", "failed", "cancelled"];
        var statusOpts = '<option value="">All Statuses</option>' + options.map(function (s) { return '<option value="' + s + '"' + (state.jobsFilter.status === s ? " selected" : "") + ">" + s + "</option>"; }).join("");
        var typeOpts = '<option value="">All Types</option><option value="print"' + (state.jobsFilter.type === "print" ? " selected" : "") + ">print</option><option value="cut"' + (state.jobsFilter.type === "cut" ? " selected" : "") + ">cut</option><option value="print-and-cut"' + (state.jobsFilter.type === "print-and-cut" ? " selected" : "") + ">print-and-cut</option>";

        var html =
          '<div class="page-header"><h2>Jobs</h2><p>' + data.total + " total jobs</p></div>" +
          '<div class="filters"><label>Status</label><select id="filter-status">' + statusOpts + '</select><label>Type</label><select id="filter-type">' + typeOpts + '</select></div>' +
          '<div class="card"><div class="card-body"><div class="table-container" id="jobs-table">' + jobsTable(data.items) + '</div></div>' +
          '<div class="pagination"><span>Page ' + data.page + " of " + Math.ceil(data.total / data.pageSize) + " (" + data.total + " items)</span>" +
          '<div class="pagination-buttons"><button class="btn" id="btn-prev"' + (data.page <= 1 ? " disabled" : "") + ">Prev</button>" +
          '<button class="btn" id="btn-next"' + (!data.hasMore ? " disabled" : "") + ">Next</button></div></div></div>';

        app.innerHTML = layout(html);

        document.getElementById("filter-status").addEventListener("change", function (e) {
          state.jobsFilter.status = e.target.value;
          state.jobsPage = 1;
          renderJobs();
        });
        document.getElementById("filter-type").addEventListener("change", function (e) {
          state.jobsFilter.type = e.target.value;
          state.jobsPage = 1;
          renderJobs();
        });
        document.getElementById("btn-prev").addEventListener("click", function () {
          if (state.jobsPage > 1) { state.jobsPage--; renderJobs(); }
        });
        document.getElementById("btn-next").addEventListener("click", function () {
          if (data.hasMore) { state.jobsPage++; renderJobs(); }
        });
      })
      .catch(function (err) {
        app.innerHTML = layout(errorHtml("Failed to load jobs: " + err.message));
      });
  }

  function renderDevices() {
    app.innerHTML = layout(loadingHtml());
    api("/devices?page=" + state.devicesPage + "&pageSize=" + state.devicesPageSize)
      .then(function (data) {
        var cards = data.items
          .map(function (d) {
            var inkBars = "";
            if (d.status.inkLevels && d.status.inkLevels.length > 0) {
              var rows = d.status.inkLevels
                .map(function (ink) {
                  return (
                    '<div class="ink-bar-row"><span class="ink-bar-label">' +
                    ink.channel.substring(0, 1) +
                    '</span><div class="ink-bar"><div class="ink-bar-fill" style="width:' +
                    ink.percentRemaining +
                    "%;background:" +
                    ink.color +
                    '"></div></div><span class="ink-bar-percent">' +
                    ink.percentRemaining +
                    "%</span></div>"
                  );
                })
                .join("");
              inkBars = '<div class="ink-bar-container">' + rows + "</div>";
            }
            return (
              '<div class="device-card"><div class="device-card-header"><h4>' +
              d.name +
              "</h4>" +
              statusBadge(d.status.state) +
              '</div><div class="device-meta"><span>' +
              d.vendor +
              "</span><span>" +
              d.type +
              '</span><span>' +
              d.protocol.toUpperCase() +
              "</span></div>" +
              '<div class="device-meta"><span>Max: ' +
              d.capabilities.maxWidthMm +
              'mm</span><span>DPI: ' +
              d.capabilities.maxDpi +
              "</span></div>" +
              inkBars +
              "</div>"
            );
          })
          .join("");

        var html =
          '<div class="page-header"><h2>Devices</h2><p>' + data.total + " devices</p></div>" +
          '<div class="device-grid">' + cards + "</div>" +
          '<div class="pagination"><span>Page ' + data.page + " of " + Math.ceil(data.total / data.pageSize) + "</span>" +
          '<div class="pagination-buttons"><button class="btn" id="btn-prev"' + (data.page <= 1 ? " disabled" : "") + ">Prev</button>" +
          '<button class="btn" id="btn-next"' + (!data.hasMore ? " disabled" : "") + ">Next</button></div></div>';

        app.innerHTML = layout(html);

        document.getElementById("btn-prev").addEventListener("click", function () {
          if (state.devicesPage > 1) { state.devicesPage--; renderDevices(); }
        });
        document.getElementById("btn-next").addEventListener("click", function () {
          if (data.hasMore) { state.devicesPage++; renderDevices(); }
        });
      })
      .catch(function (err) {
        app.innerHTML = layout(errorHtml("Failed to load devices: " + err.message));
      });
  }

  function renderReports() {
    app.innerHTML = layout(loadingHtml());
    Promise.all([api("/reports/production"), api("/reports/efficiency")])
      .then(function (results) {
        var prod = results[0];
        var eff = results[1];

        var statusKeys = ["completed", "failed", "cancelled", "active", "queued"];
        var statusLabels = ["Completed", "Failed", "Cancelled", "Active", "Queued"];
        var statusVals = [prod.byStatus.completed, prod.byStatus.failed, prod.byStatus.cancelled, prod.byStatus.active, prod.byStatus.queued];
        var maxStatus = Math.max.apply(null, statusVals.concat([1]));

        var statusBars = statusKeys.map(function (k, i) {
          var h = Math.max(4, (statusVals[i] / maxStatus) * 180);
          return (
            '<div class="bar-chart-column"><div class="bar-chart-value">' +
            statusVals[i] +
            '</div><div class="bar-chart-bar" style="height:' +
            h + "px;background:" + barColor(i) +
            '"></div><div class="bar-chart-label">' +
            statusLabels[i] +
            "</div></div>"
          );
        }).join("");

        var typeKeys = ["print", "cut", "print-and-cut"];
        var typeLabels = ["Print", "Cut", "Print & Cut"];
        var typeVals = [prod.byType.print, prod.byType.cut, prod.byType["print-and-cut"]];
        var maxType = Math.max.apply(null, typeVals.concat([1]));

        var typeBars = typeKeys.map(function (k, i) {
          var h = Math.max(4, (typeVals[i] / maxType) * 180);
          return (
            '<div class="bar-chart-column"><div class="bar-chart-value">' +
            typeVals[i] +
            '</div><div class="bar-chart-bar" style="height:' +
            h + "px;background:" + barColor(i) +
            '"></div><div class="bar-chart-label">' +
            typeLabels[i] +
            "</div></div>"
          );
        }).join("");

        var cb = prod.costBreakdown;
        var html =
          '<div class="page-header"><h2>Reports</h2><p>Production analytics</p></div>' +
          '<div class="report-section"><h3>Job Status Distribution</h3><div class="card"><div class="card-body"><div class="bar-chart">' + statusBars + "</div></div></div></div>" +
          '<div class="report-section"><h3>Job Type Distribution</h3><div class="card"><div class="card-body"><div class="bar-chart">' + typeBars + "</div></div></div></div>" +
          '<div class="report-section"><h3>Cost Breakdown</h3><div class="cost-grid">' +
          '<div class="cost-item"><div class="cost-label">Material</div><div class="cost-value">' + formatCurrency(cb.materialCents) + "</div></div>" +
          '<div class="cost-item"><div class="cost-label">Ink</div><div class="cost-value">' + formatCurrency(cb.inkCents) + "</div></div>" +
          '<div class="cost-item"><div class="cost-label">Labour</div><div class="cost-value">' + formatCurrency(cb.labourCents) + "</div></div>" +
          '<div class="cost-item"><div class="cost-label">Total Revenue</div><div class="cost-value" style="color:var(--accent)">' + formatCurrency(cb.totalCents) + "</div></div>" +
          "</div></div>" +
          '<div class="report-section"><h3>Efficiency Metrics</h3><div class="stats-grid">' +
          statCard("Avg Job Time", formatTime(eff.avgJobTimeMinutes), "info") +
          statCard("Throughput", eff.throughputPerDay + " jobs/day", "accent") +
          statCard("Utilization", eff.utilizationPercent + "%", "success") +
          statCard("Avg Ink Cost / Job", formatCurrency(eff.avgInkCostPerJobCents), "warning") +
          statCard("Jobs Analyzed", eff.jobsAnalyzed, "") +
          "</div></div>";

        app.innerHTML = layout(html);
      })
      .catch(function (err) {
        app.innerHTML = layout(errorHtml("Failed to load reports: " + err.message));
      });
  }

  function route() {
    var hash = window.location.hash.replace("#/", "") || "dashboard";
    state.currentRoute = hash;
    if (state.refreshTimer) clearInterval(state.refreshTimer);

    switch (hash) {
      case "jobs":
        renderJobs();
        break;
      case "devices":
        renderDevices();
        break;
      case "reports":
        renderReports();
        break;
      default:
        renderDashboard();
        state.refreshTimer = setInterval(function () {
          if (state.currentRoute === "dashboard") renderDashboard();
        }, 30000);
        break;
    }
  }

  window.addEventListener("hashchange", route);
  route();
})();
