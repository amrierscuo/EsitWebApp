const MAX_POINTS = 20;

function createChart(canvasId, label, borderColor) {
  const chart = new Chart(document.getElementById(canvasId), {
    type: 'line',
    data: { labels: [], datasets: [{ label, data: [], borderColor, borderWidth: 2 }] },
    options: { animation: false }
  });
  let count = 0;
  return values => {
    const { labels, datasets: [{ data }] } = chart.data;
    for (const value of values) {
      labels.push(String(++count));
      data.push(value);
    }
    labels.splice(0, labels.length - MAX_POINTS);
    data.splice(0, data.length - MAX_POINTS);
    chart.update();
  };
}

const addTemperatures = createChart('myChartTemp', 'Temperatura (°C)', 'rgba(255, 159, 64, 1)');
const addHumidities = createChart('myChartHum', 'Umidità (%)', 'rgba(75, 192, 192, 1)');

function addReadings(readings) {
  addTemperatures(readings.map(reading => reading.temperatura));
  addHumidities(readings.map(reading => reading.umidita));
}
