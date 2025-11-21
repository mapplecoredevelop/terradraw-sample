import { useRef, useEffect, useState } from "react";
import "bootstrap/dist/css/bootstrap.min.css";
import FormCheck from "react-bootstrap/FormCheck"; // FormCheckをインポート
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MaplibreTerradrawControl } from "@watergis/maplibre-gl-terradraw";
import "@watergis/maplibre-gl-terradraw/dist/maplibre-gl-terradraw.css";

const MAP_CENTER = [139.753, 35.684]; // 東京駅周辺
const MAP_ZOOM = 15;

function App() {
  const mapContainer = useRef(null);
  const [mapInstance, setMapInstance] = useState(null);
  const [terradrawInstance, setTerradrawInstance] = useState(null);
  const [selectedFeatureId, setSelectedFeatureId] = useState(null);
  const [isSplitMode, setIsSplitMode] = useState(false);

  useEffect(() => {
    if (mapInstance) return;

    // ----------------------------------------------------
    // 1. MapLibre GL JS の初期化
    // ----------------------------------------------------
    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: {
        version: 8,
        sources: {
          t_pale: {
            type: "raster",
            tiles: [
              "https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png",
            ],
            tileSize: 256,
            attribution:
              '<a href="http://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html" target="_blank">地理院タイル</a>',
          },
        },
        layers: [
          {
            id: "t_pale",
            type: "raster",
            source: "t_pale",
            minzoom: 0,
            maxzoom: 18,
          },
        ],
      },
      center: MAP_CENTER,
      zoom: MAP_ZOOM,
    });

    // ----------------------------------------------------
    // 2. Terradraw プラグインの動的導入と初期化
    // ----------------------------------------------------
    const terradrawCtl = new MaplibreTerradrawControl({
      modes: ["render", "linestring", "select", "delete-selection", "delete"],
      open: true,
    });
    map.addControl(terradrawCtl, "top-left");

    const terradraw = terradrawCtl.getTerraDrawInstance();
    // Terradrawの地物選択イベント
    terradraw.on("select", (id) => {
      console.log("selected:", id);
      console.log(terradraw.getSnapshotFeature(id));
      setSelectedFeatureId(id);
      setIsSplitMode(false); // 選択が変わったら分割モードをOFFに
    });
    // Terradrawの選択解除イベント
    terradraw.on("deselect", () => {
      console.log("deselected");
      setSelectedFeatureId(null);
      setIsSplitMode(false); // 選択解除で分割モードをOFFに
    });

    setMapInstance(map);
    setTerradrawInstance(terradraw);

    // クリーンアップ関数
    return () => {
      if (mapInstance) {
        mapInstance.remove();
      }
    };
  }, [mapInstance]);

  // 分割モード中のダブルクリックイベントを処理する
  useEffect(() => {
    if (!mapInstance || !isSplitMode || !terradrawInstance) return;

    const layerId = "td-point"; // ユーザー指定のレイヤーID

    const handleDoubleClick = (e) => {
      if (e.features && e.features.length > 0) {
        const clickedFeature = e.features[0];

        // クリックされたポイントの座標
        const dividePointCoordinate = clickedFeature.geometry.coordinates;

        // 選択されているラインのフィーチャを取得
        const lineFeature =
          terradrawInstance.getSnapshotFeature(selectedFeatureId);
        if (!lineFeature || lineFeature.geometry.type !== "LineString") {
          console.warn("選択されている地物はラインではありません。");
          return;
        }

        // ラインの頂点座標のリスト
        const lineCoordinates = lineFeature.geometry.coordinates;

        let closestPointIndex = -1;
        let minDistance = Infinity;

        lineCoordinates.forEach((point, index) => {
          const distance = Math.sqrt(
            Math.pow(point[0] - dividePointCoordinate[0], 2) +
              Math.pow(point[1] - dividePointCoordinate[1], 2)
          );

          if (distance < minDistance) {
            minDistance = distance;
            closestPointIndex = index;
          }
        });

        if (closestPointIndex > -1) {
          // クリックされた頂点が始点または終点かチェック
          if (
            closestPointIndex === 0 ||
            closestPointIndex === lineCoordinates.length - 1
          ) {
            alert("ラインの端点は分割できません。");
            return;
          }

          // 分割処理
          const line1Coords = lineCoordinates.slice(0, closestPointIndex + 1);
          const line2Coords = lineCoordinates.slice(closestPointIndex);

          // 元のフィーチャを削除
          terradrawInstance.removeFeatures([selectedFeatureId]);

          // 新しい2つのフィーチャを追加
          const newId = terradrawInstance.getFeatureId();
          terradrawInstance.addFeatures([
            {
              id: newId,
              type: "Feature",
              geometry: {
                type: "LineString",
                coordinates: line1Coords,
              },
              properties: {
                mode: "linestring",
              },
            },
            {
              type: "Feature",
              geometry: {
                type: "LineString",
                coordinates: line2Coords,
              },
              properties: {
                mode: "linestring",
              },
            },
          ]);
          // 分割した先頭のラインを選択状態にする
          terradrawInstance.selectFeature(newId);

          alert("ラインを分割しました。");
        }
      }
    };

    // dblclickイベントはmapがloadされた後でないとレイヤーを認識できない場合がある
    const setupListener = () => {
      if (mapInstance.getLayer(layerId)) {
        mapInstance.on("dblclick", layerId, handleDoubleClick);
      } else {
        console.warn(`レイヤー "${layerId}" が見つかりません。`);
      }
    };

    if (mapInstance.isStyleLoaded()) {
      setupListener();
    } else {
      mapInstance.once("styledata", setupListener);
    }

    return () => {
      if (mapInstance) {
        mapInstance.off("dblclick", layerId, handleDoubleClick);
      }
    };
  }, [mapInstance, isSplitMode, terradrawInstance, selectedFeatureId]);

  return (
    <>
      <div ref={mapContainer} style={{ height: "100vh" }} />
      {selectedFeatureId && (
        <div
          style={{
            position: "absolute",
            bottom: "20px",
            left: "20px",
            zIndex: 1000,
            backgroundColor: "rgba(0, 0, 0, 0.8)", // 背景色を追加
            padding: "10px",
            borderRadius: "5px",
            display: "flex",
            alignItems: "center",
          }}
        >
          <FormCheck
            type="switch"
            id="split-mode-switch"
            label={`分割モード ${isSplitMode ? "ON" : "OFF"}`}
            checked={isSplitMode}
            onChange={(e) => setIsSplitMode(e.currentTarget.checked)}
            style={{ color: "white" }} // ラベルの文字色を白に
          />
        </div>
      )}
    </>
  );
}

export default App;
