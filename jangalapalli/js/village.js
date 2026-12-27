/* Everything that belongs to one village. Prices, rates and people are not here: they are in the database. */
window.VILLAGE = {
  "slug": "jangalapalli",
  "name": "Jangalapalli",
  "nameTe": "జంగాలపల్లి",
  "orderPrefix": "JP",
  "timeZone": "Asia/Kolkata",
  "firstFarm": {
    "id": "sivarathri-farms",
    "name": "Sivarathri Farms",
    "nameTe": "శివరాత్రి ఫార్మ్స్",
    "crops": [
      "rice"
    ],
    "line": "The first farm on this site, beside Jangalapalli village. It grows rice.",
    "lineTe": "ఈ సైట్‌లో మొదటి పొలం, జంగాలపల్లి పక్కనే. ఇక్కడ వరి పండిస్తారు."
  },
  "hub": {
    "name": "Nellore",
    "nameTe": "నెల్లూరు",
    "km": 82
  },
  "point": {
    "name": "Nellore morning stall",
    "nameTe": "నెల్లూరు ఉదయం స్టాల్",
    "note": "Gandhi Nagar, Nellore",
    "noteTe": "గాంధీ నగర్, నెల్లూరు"
  },
  "collect": {
    "name": "The school in Jangalapalli",
    "nameTe": "జంగాలపల్లిలోని పాఠశాల"
  },
  "times": window.VILLAGE_DB.times,
  "settings": {
    "transportPerKg": 0,
    "platformPercent": 0,
    "vehicleCost": 0,
    "minimumLoad": 0,
    "crateKg": 20,
    "state": {
      "milk": "soon",
      "curd": "soon",
      "eggs": "soon",
      "chicken": "hidden",
      "fish": "hidden"
    },
    "model": "buy",
    "prices": {}
  }
};
