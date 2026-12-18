"use strict";

let ndx = null;
const graphs = {};

let meps = [];
let votes = [];
let config = {};
let parties = [];
// fetched once: explains why a non-roll-call vote has no per-MEP data
let explanations = {};
let cardPromise = null;
const getParty = (name, country) => {
  const c = (country || "").toLowerCase();
  const party = parties.find((d) => d.party === name && d.country.toLowerCase() === c);
  return party;
};
window.getParty = getParty;

// The party logo: the file parties.csv points at (Wikidata P154 on Commons),
// else the older twitter-avatar mirror. Empty when we have neither.
const partyLogo = (p) =>
  (p &&
    (p.picture ||
      (p.twitter
        ? "https://pics.mepwatch.eu/parties/" +
          p.twitter.toLowerCase() +
          ".jpg"
        : ""))) ||
  "";
window.partyLogo = partyLogo;

let voteid = urlParam("v");
//const results = "for,against,abstention,no show,excused,attended".split(",");
const results = "for,against,abstention,attended,no show,excused".split(",");

const groupOrder = [
  "The Left",
  "Greens/EFA",
  "S&D",
  "Renew",
  "EPP",
  "ECR",
  "Patriots",
  "ESN",
  "NA",
];
window.groupOrder = groupOrder;
// Map key = "country|party" → eugroup, built from meps data on load
let partyGroupMap = {};
window.partyGroupMap = partyGroupMap;

// Generic tooltip HTML for vote breakdown charts
// d: data object with value having total count and per-result counts
// headerLabel: function(d) returning header label string (can include HTML)
// totalKey: property name for total count (e.g. "count" or "nb.count")
const voteTipHtml = (d, headerLabel, totalKey) => {
  var total = totalKey.split(".").reduce(function (o, k) { return o && o[k]; }, d.value);
  var t = "<h3 class='d-flex flex-row justify-content-between'>" +
    headerLabel(d) +
    "<span class='d-inline-flex p-2 badge text-bg-primary ms-2'>" +
    total +
    "</span></h3>";
  results.forEach(function (r) {
    var c = d.value[r] ? d.value[r].count : 0;
    if (c > 0) {
      var colorMap = { for: "#27ae60", against: "#c0392b", abstention: "#2980b9" };
      t += "<div class='d-flex flex-row justify-content-between'><div class='p-1 bd-highlight me-auto w-50'><svg class='icon' width='16' height='16' style='color:" +
        (colorMap[r] || "inherit") +
        "'><use href='#icon-" +
        r +
        "'/></svg> " +
        r +
        "</div><div class='p-1 w-25'>" +
        c +
        "</div><div class='p-1 w-25'>" +
        formatPercent(c / total) +
        "</div></div>";
    }
  });
  return t;
};
window.voteTipHtml = voteTipHtml;

// Map eugroup name to logo filename (for img src)
const groupLogoFile = (name) => {
  const map = {
    "The Left": "leftgue",
    "Greens/EFA": "greensefa",
    "S&D": "sd",
    Renew: "renew",
    EPP: "epp",
    ECR: "ecr",
    Patriots: "patriots",
    ESN: "esn",
    NA: "ni",
  };
  return "img/eugroups/" + (map[name] || name) + ".png";
};
window.groupLogoFile = groupLogoFile;

const flag = (isoCode) => {
  const offset = 127397;
  return isoCode
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(char.charCodeAt(0) + offset));
  // U+1F6A9
};

// Function to convert array of objects to CSV
function arrayToCSV(data) {
  const csvRows = [];
  // Get the headers
  const headers = Object.keys(data[0]);
  csvRows.push(headers.join(","));

  // Loop over the rows
  for (const row of data) {
    const values = headers.map((header) => {
      const escaped = ("" + row[header]).replace(/"/g, '\\"');
      return `"${escaped}"`;
    });
    csvRows.push(values.join(","));
  }

  return csvRows.join("\n");
}

function downloadCSV(id) {
  const data =graphs.table.dimension().top(Infinity).map (d => ({vote:d.vote,firstname:d.firstname,lastname:d.lastname,country:d.country,id:d.epid,group:d.eugroup,party:d.party}));
//  const data = ndx.all().map (...
  const csvData = arrayToCSV(data);
  const blob = new Blob([csvData], { type: "text/csv" });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.setAttribute("href", url);
  a.setAttribute("download", id? 'mepwatch-' + id +'.csv' : 'mepwatch-vote.csv');
  a.click();
}


const groupAlias = {
  "Verts/ALE": "Greens/EFA",
  PPE: "EPP",
  NI: "NA",
  //  "The Left": "GUE/NGL",
  "GUE/NGL": "The Left",
  "PfE": "Patriots",
};

var countries = {
  be: "Belgium",
  bg: "Bulgaria",
  cz: "Czech Republic",
  dk: "Denmark",
  de: "Germany",
  ee: "Estonia",
  ie: "Ireland",
  gr: "Greece",
  es: "Spain",
  fr: "France",
  hr: "Croatia",
  it: "Italy",
  cy: "Cyprus",
  lv: "Latvia",
  lt: "Lithuania",
  lu: "Luxembourg",
  hu: "Hungary",
  mt: "Malta",
  nl: "Netherlands",
  at: "Austria",
  pl: "Poland",
  pt: "Portugal",
  ro: "Romania",
  si: "Slovenia",
  sk: "Slovakia",
  fi: "Finland",
  se: "Sweden",
  gb: "United Kingdom",
};

var iconify = function (name, prefix) { 
  if (prefix === "flag") return flag(name);
  prefix = prefix || "icon";
  return (
    '<svg class="icon icon-' +
    name +
    '"><title>' +
    name +
    '</title><use href="#' +
    prefix +
    "-" +
    name +
    '" /></svg>'
  );
};


var percentagecolor = d3
  .scaleLinear()
  .domain([0, 49, 50, 51, 100])
  .range(["#27ae60", "#C8E6C9", "#9E9E9E", "#ffcdd2", "#d35400"])
  .interpolate(d3.interpolateHcl);

const dateParse = d3.utcParse("%Y-%m-%d");
const dateTimeParse = d3.utcParse("%Y-%m-%d %H:%M:%S");
const dayFormat = d3.timeFormat("%Y-%m-%d");
const dateFormat = d3.timeFormat("%Y-%m-%d %H:%M:%S");
const formatPercent = d3.format(".0%");

var mwbaseUrl = new URL(document.currentScript && document.currentScript.src); 

function dataUrl (path) {
  if (!mwbaseUrl)
    console.error("mwbaseUrl undefined",document.currentScript?.src);
  
  const url = new URL("../"+path, mwbaseUrl);
  return url;
}

function download(voteid, callback) {
  function isActive(d) {
    //relies on global config.date, the date of the vote 
//TODO : add start10 and use it
    return d.start9 <= config.date && (d.end == null || d.end >= config.date);
  }
  const q = d3.queue();

console.log ("download...");
  q.defer(dl_meps)
    .defer(dl_details)
    .defer(dl_votes)
    .defer(dl_parties)
    .defer(dl_explanation)
    .awaitAll(function (error, r) {
      if (error) throw error;
      renderExplanation();
      let length = votes.length;
      meps = r[0].filter(isActive); //first deferred download is the list of all meps, only keep the active during the vote
      parties = r[3] || []; // parties data
      for (let j = 0; j < meps.length; j++) {
        let m = meps[j];
        if (groupAlias[m.eugroup]) {
          m.eugroup = groupAlias[m.eugroup];
        }
        for (let i = 0; i < length; i++) {
          if (votes[i].mepid == m.voteid) {
            if (
              votes[i].eugroup !== m.eugroup &&
              groupAlias[votes[i].eugroup] !== m.eugroup
            ) {
              m.prevGroup = groupAlias[votes[i].eugroup] || votes[i].eugroup;
              console.log(
                "group change",
                m.lastname,
                m.eugroup,
                votes[i].eugroup,
                m.prevGroup
              );
            }
            meps[j].vote = votes[i].result;
            votes[i].processed = true;
            break;
          }
        }
        if (!meps[j].vote) {
          meps[j].vote = "no show";
        }
      }
      //TODO: handle this properly, this is a big problem
      var errors = [];
      votes.forEach(function (v) {
        if (!v.processed) {
          errors.push(v);
          //          meps.push({firstname:"aaa",lastname:v.name,eugroup:"?",country:"?",vote:v.result});
        }
      });
      if (errors.length) {
        console.log(errors);
        /*        d3
          .select("main")
          .insert("div", ":first-child")
          .attr("class", "alert alert-danger")
          .html(
            "<h1>They are " +
              errors.length +
              " votes that we couldn't process. Contact Xavier</h1>"
          );*/
      }
      votes = null;

      // Build party→eugroup lookup for ordering
      meps.forEach(function (m) {
        partyGroupMap[m.country + "|" + m.party] = m.eugroup;
      });
      config.nb = meps.length;
      ndx = crossfilter(meps);
      meps = null;
      callback();
    });
}


function dl_details(callback) {
  cardPromise = d3.json(dataUrl("cards/" + voteid + ".json"));
  cardPromise
    .then(function (d) {
      document.title =
        (d.name == "CHANGE ME" ? "" : d.name) +
        " " +
        d.report +
        " " +
        d.date +
        " " +
        d.description;
      d.day = dateParse(d.date.substring(0, 10));
      d.date = dateTimeParse(d.date) || d.day; //bug, on some rollcalls, the date isn't the voting timestamp but the day
      config = d;
      config.win = config.for > config.against ? "for" : "against";
      callback(null);
    })
    .catch(function (d) {
      //we have a problem with the json
      d3.csv("data/item_rollcall.csv", function (d) {
        if (d.identifier != voteid) return;
        d.day = dateParse(d.date.substring(0, 10));
        d.date = dateTimeParse(d.date);
        config = d;
        config.win = config.for > config.against ? "for" : "against";
        return d;
      }).then(function (d) {
        //      draw();
        callback(null);
      });
      d3.select("main")
        .insert("div", ":first-child")
        .attr("class", "alert alert-danger")
        .html(
          "<h1>There is an error in the file that we couldn't process. Contact Xavier</h1>"
        );
      console.log(d);
      //    callback(null);
    });
}
// A vote with outcome LAPSED was never put to the ballot (the amendment was
// superseded or the text fell first), WITHDRAWN means the group pulled its
// request. There is no result, no per-MEP record and no time: method is null now.
function notHeld(meta) {
  return !!meta && /^(LAPSED|WITHDRAWN)$/i.test(meta.outcome || "");
}

function dl_votes(callback) {
  // Hand/electronic/secret votes have no per-MEP record; the card json is the
  // only source of the vote type, so wait for it instead of fetching a csv that
  // does not exist.
  (cardPromise || Promise.resolve(null)).then(function (meta) {
    if (notHeld(meta)) {
      votes = [];
      return callback(null);
    }
    if (meta && meta.method && meta.method !== "RCV") {
      votes = [];
      console.log("not a roll-call vote (" + meta.method + "), no per-MEP data");
      return callback(null);
    }
    dl_votes_csv(callback);
  }, function () {
    dl_votes_csv(callback);
  });
}

function dl_votes_csv(callback) {
  d3.csv(dataUrl("cards/" + voteid + ".csv"), function (d) {
    if (!d.mepid) return null;
    d.mepid = +d.mepid;
    d.vote_id = +d.vote_id;
    d.identifier = +d.identifier;
    if (groupAlias[d.eugroup]) {
      d.eugroup = groupAlias[d.eugroup];
    }
    return d;
  }).then(function (d) {
    votes = d;
    callback(null);
  });
}

function dl_explanation(callback) {
  d3.json(dataUrl("data/explanation.json"))
    .then(function (d) {
      explanations = d || {};
      callback(null);
    })
    .catch(function () {
      explanations = {};
      callback(null);
    });
}

// A hand/electronic/secret vote has no per-MEP data at all: say so instead of
// showing empty charts.
// The text the vote was about, when it was on part of a text (a split part of a
// resolution), or the report summary when it was on the whole text.
function renderVotedText() {
  if (!config.part_text) return;
  var ordinals = ["", "first", "second", "third", "fourth", "fifth", "sixth"];
  var heading;
  // a model-written text (a report summary, or a summarised amendment) has no
  // title of its own: the vote name in h2 already says what it is
  if (config.part_kind === "summary" || config.part_source === "summary")
    heading = "";
  else
    heading =
      (config.section || "the text") +
      (config.part
        ? ", " + (ordinals[config.part] || config.part + "th") + " part"
        : "");

  // the summary is written in light markdown: "- " bullets and **bold** labels
  function inline(text) {
    return text.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  }

  var body;
  if (config.part_kind === "summary" || config.part_source === "summary") {
    // a paragraph, then bullet points (light markdown, not a verbatim quote)
    body = config.part_text
      .split(/\n/)
      .map(function (line) {
        var t = line.trim();
        if (!t) return "";
        if (/^[-*]\s/.test(t))
          return "<li>" + inline(t.replace(/^[-*]\s+/, "")) + "</li>";
        return "<p>" + inline(t) + "</p>";
      })
      .join("")
      .replace(/(<li>.*<\/li>)+/g, function (list) {
        return "<ul>" + list + "</ul>";
      });
  } else {
    body = "<blockquote>" + config.part_text + "</blockquote>";
    if (config.part_kind === "without-words" || config.part_kind === "with-words")
      body +=
        "<p class='text-muted small'>This part is that paragraph of the text with those words removed or kept.</p>";
    if (config.part_kind === "words")
      body +=
        "<p class='text-muted small'>This part is those words of the text.</p>";
  }
  // the paragraph the part comes from, with the words marked: <del> when the
  // part removes them, <b> when the part is (or keeps) them
  if (config.part_context) {
    body +=
      "<p class='text-muted small mt-3'>In the text</p>" +
      "<blockquote class='part-context'>" +
      config.part_context +
      "</blockquote>";
  }

  // where the text comes from: the range document, the VOT XML, the report page
  if (config.part_source_url) {
    body +=
      "<p class='text-muted small mt-2'>Source: <a target='source' href='" +
      config.part_source_url +
      "'>" +
      (config.part_source === "doceo"
        ? "the amendment document"
        : config.part_source === "vot-xml"
          ? "the vote results XML"
          : "the report") +
      "</a></p>";
  }

  d3.select("#voted-text").html(
    (heading ? "<h4>" + heading + "</h4>" : "") + body,
  );
}

function renderExplanation() {
  if (notHeld(config)) {
    var why =
      String(config.outcome).toUpperCase() === "WITHDRAWN"
        ? "its authors withdrew it before the vote"
        : "it lapsed before the vote — usually because a later or identical amendment was adopted first, or because the text it amends was rejected";
    d3.select("#explanation").html(
      "<h4>The vote was not held</h4><p>This vote is recorded, but never took " +
        "place: " +
        why +
        ". There is therefore no result and no per-MEP data.</p>"
    );
    return;
  }
  const method = config.method;
  if (!method || method === "RCV") return;
  const text = explanations[method] || explanations.default || "";
  if (!text) return;
  d3.select("#explanation").html(
    "<h4>This was not a roll-call vote (" +
      method.toLowerCase() +
      ")</h4>" +
      text
        .split("\n\n")
        .map(function (par) {
          return "<p>" + par + "</p>";
        })
        .join(""),
  );
  d3.select("#map").classed("d-none", true);
}

function dl_meps(callback) {
  d3.csv(dataUrl ("data/meps.csv"), function (d) {
    //      d.date=dateParse(d.date.substring(0,10));
    //      if (!d.date) {console.log(d)};
    d.voteid = +d.epid; // we are now joining on the epid
    d.epid = +d.epid;
    d.active = d.active == "true";
    d.birthdate = dateParse(d.birthdate);
    d.start = dateParse(d.start);
    d.start9 = d.start;
    //      d.end = d.end == "" ? null : dateParse(d.end);
    if (d.end !== "") {
      d.end = dateParse(d.end);
      d.end.setDate(d.end.getDate() + 1);
    } else {
      d.end = null;
    }
    return d;
  }).then(function (d) {
    //      draw();
    callback(null, d);
  });
}

function dl_parties(callback) {
  const p = d3.csv(dataUrl("data/parties.csv"), function (d) {
    return d;
  });
  if (callback)
    p.then(function (d) {
      callback(null, d);
    });
  return p;
}


d3.select(window).on("resize.updatedc", function () {
  dc.events.trigger(function () {
    dc.chartRegistry.list().forEach(function (chart) {
      if (chart.fixedSize) return;
      var container = chart.root().node();
      if (!container) return; // some graphs don't have a node (?!)
      container = container.parentNode.getBoundingClientRect();
      chart.width(container.width);
      chart.rescale && chart.rescale(); // some graphs don't have a rescale
    });

    dc.redrawAll();
  }, 500);
});

dc.config.defaultColors(d3.schemeCategory10);

function urlParam(name, value) {
  if (typeof value == "string") {
    var uri = window.location.href;
    value = encodeURIComponent(value);
    var re = new RegExp("([?&])" + name + "=.*?(&|#|$)", "i");
    if (uri.match(re)) {
      uri = uri.replace(re, "$1" + name + "=" + value + "$2");
    } else {
      var hash = "";
      if (uri.indexOf("#") !== -1) {
        hash = uri.replace(/.*#/, "#");
        uri = uri.replace(/#.*/, "");
      }
      var separator = uri.indexOf("?") !== -1 ? "&" : "?";
      uri = uri + separator + name + "=" + value + hash;
    }
    history.pushState({ q: value }, "search for " + value, uri);
    return uri;
  } else {
    var results = new RegExp("[?&]" + name + "=([^&#]*)").exec(
      window.location.href
    );
    if (results == null) {
      return null;
    } else {
      return decodeURIComponent(results[1]) || 0;
    }
  }
}

setTimeout ( () => {

document.dispatchEvent(new CustomEvent('mepwatch.vote_ready', {
  detail: {
    ndx,
    graphs,
    meps,
    config,
    baseUrl:mwbaseUrl,
  }
}));

}, 0);


