// acad.js — turns an acad-ts CadDocument (pure JavaScript DWG/DXF reader) into the same
// shape that LibreDWG's convert() returns, so scene.js can draw either one.
// Used when the WebAssembly engine cannot load (for example inside the Claude page).

const P = p => (p ? { x: +p.x || 0, y: +p.y || 0, z: +p.z || 0 } : { x: 0, y: 0, z: 0 });
const arr = c => { try { return c ? [...c] : []; } catch (e) { return []; } };
const nm = o => { try { return o ? o.name : ''; } catch (e) { return ''; } };

function colorOf(c) {
  const o = {};
  try {
    if (!c) { o.colorIndex = 256; return o; }
    if (c.isByLayer) o.colorIndex = 256;
    else if (c.isByBlock) o.colorIndex = 0;
    else if (c.isTrueColor) o.color = c.trueColor & 0xffffff;
    else o.colorIndex = c.index;
  } catch (e) { o.colorIndex = 256; }
  return o;
}
function base(e, type) {
  return { type, layer: nm(e.layer) || '0', lineType: nm(e.lineType), lineTypeScale: e.lineTypeScale, isVisible: !e.isInvisible, extrusionDirection: P(e.normal || { z: 1 }), ...colorOf(e.color) };
}
const textFields = e => ({ text: e.value ?? '', startPoint: P(e.insertPoint), endPoint: P(e.alignmentPoint), textHeight: e.height, rotation: e.rotation || 0, xScale: e.widthFactor || 1, halign: e.horizontalAlignment || 0, valign: e.verticalAlignment || 0 });

function edgeOf(g) {
  const k = g.constructor.name;
  if (k.endsWith('Line') && g.start) return { type: 1, start: P(g.start), end: P(g.end) };
  if (k.endsWith('Arc')) return { type: 2, center: P(g.center), radius: g.radius, startAngle: g.startAngle, endAngle: g.endAngle, isCCW: g.counterClockWise !== false };
  if (k.endsWith('Ellipse')) return { type: 3, center: P(g.center), end: P(g.majorAxisEndPoint), lengthOfMinorAxis: g.minorToMajorRatio, startAngle: g.startAngle, endAngle: g.endAngle, isCCW: g.counterClockWise !== false };
  if (k.endsWith('Spline')) return { type: 4, degree: g.degree, knots: g.knots || [], controlPoints: (g.controlPoints || []).map(p => ({ x: p.x, y: p.y, weight: g.isRational ? p.z : 1 })), fitDatum: (g.fitPoints || []).map(P) };
  return null;
}
function hatchPaths(e) {
  const out = [];
  for (const p of (e.paths || [])) {
    const edges = p.edges || [];
    if (edges.length === 1 && edges[0].vertices) {
      const pl = edges[0];
      out.push({ hasBulge: true, isClosed: pl.isClosed !== false, vertices: pl.vertices.map(v => ({ x: v.x, y: v.y, bulge: v.z || 0 })) });
    } else out.push({ edges: edges.map(g => g.vertices ? null : edgeOf(g)).filter(Boolean) });
  }
  return out;
}

export function mapEntity(e) {
  if (!e) return null;
  const k = e.constructor.name;
  try {
    switch (k) {
      case 'Line': return { ...base(e, 'LINE'), startPoint: P(e.startPoint), endPoint: P(e.endPoint) };
      case 'Arc': return { ...base(e, 'ARC'), center: P(e.center), radius: e.radius, startAngle: e.startAngle, endAngle: e.endAngle };
      case 'Circle': return { ...base(e, 'CIRCLE'), center: P(e.center), radius: e.radius };
      case 'Ellipse': return { ...base(e, 'ELLIPSE'), center: P(e.center), majorAxisEndPoint: P(e.majorAxisEndPoint), axisRatio: e.radiusRatio, startAngle: e.startParameter, endAngle: e.endParameter };
      case 'LwPolyline': return { ...base(e, 'LWPOLYLINE'), flag: e.isClosed ? 0x200 : 0, vertices: arr(e.vertices).map(v => ({ x: v.location.x, y: v.location.y, bulge: v.bulge || 0 })) };
      case 'Polyline2D': case 'Polyline3D': return { ...base(e, k === 'Polyline2D' ? 'POLYLINE2D' : 'POLYLINE3D'), flag: e.isClosed ? 1 : 0, vertices: arr(e.vertices).map(v => ({ x: v.location.x, y: v.location.y, z: v.location.z, bulge: v.bulge || 0, flag: v._flags ?? v.flags ?? 0 })) };
      case 'PolyfaceMesh': case 'PolygonMesh': return { ...base(e, 'POLYLINE3D'), flag: 64, vertices: [] };
      case 'Spline': return { ...base(e, 'SPLINE'), degree: e.degree, knots: e.knots || [], weights: e.weights || [], controlPoints: (e.controlPoints || []).map(P), fitPoints: (e.fitPoints || []).map(P), flag: e.isClosed ? 1 : 0 };
      case 'TextEntity': return { ...base(e, 'TEXT'), ...textFields(e) };
      case 'AttributeEntity': return { ...base(e, 'ATTRIB'), ...textFields(e), tag: e.tag, flags: e.flags || 0 };
      case 'AttributeDefinition': return { ...base(e, 'ATTDEF'), ...textFields(e), tag: e.tag, flags: e.flags || 0 };
      case 'MText': return { ...base(e, 'MTEXT'), insertionPoint: P(e.insertPoint), textHeight: e.height, rectWidth: e.rectangleWidth || 0, attachmentPoint: e.attachmentPoint || 1, text: e.value ?? '', direction: P(e.alignmentPoint), rotation: e.rotation || 0, lineSpacing: e.lineSpacing || 1 };
      case 'Insert': return { ...base(e, 'INSERT'), name: nm(e.block), insertionPoint: P(e.insertPoint), xScale: e.xScale ?? 1, yScale: e.yScale ?? 1, rotation: e.rotation || 0, columnCount: e.columnCount || 1, rowCount: e.rowCount || 1, columnSpacing: e.columnSpacing || 0, rowSpacing: e.rowSpacing || 0, attribs: arr(e.attributes).map(mapEntity).filter(Boolean) };
      case 'Hatch': return { ...base(e, 'HATCH'), patternName: e.pattern?.name || '', solidFill: e.isSolid ? 1 : 0, boundaryPaths: hatchPaths(e), definitionLines: (e.pattern?.lines || []).map(l => ({ angle: l.angle, base: P(l.basePoint), offset: P(l.offset), dashLengths: l.dashLengths || [] })) };
      case 'Solid': case 'Face3D': return { ...base(e, k === 'Solid' ? 'SOLID' : '3DFACE'), corner1: P(e.firstCorner), corner2: P(e.secondCorner), corner3: P(e.thirdCorner), corner4: P(e.fourthCorner) };
      case 'Point': return { ...base(e, 'POINT'), position: P(e.location) };
      case 'XLine': case 'Ray': return { ...base(e, k === 'XLine' ? 'XLINE' : 'RAY'), firstPoint: P(e.firstPoint || e.startPoint), unitDirection: P(e.direction) };
      case 'Leader': return { ...base(e, 'LEADER'), vertices: (e.vertices || []).map(P), isArrowheadEnabled: !!e.arrowHeadEnabled };
      case 'MultiLeader': {
        const cd = e.contextData || {};
        return { ...base(e, 'MULTILEADER'), doglegEnabled: true, arrowheadSize: cd.arrowheadSize || 2.5,
          leaderSections: (cd.leaderRoots || []).map(r => ({ leaderLines: (r.lines || []).map(l => ({ vertices: (l.points || []).map(P) })), lastLeaderLinePoint: r.connectionPoint ? P(r.connectionPoint) : null, doglegVector: P(r.direction), doglegLength: r.landingDistance || 0 })),
          textContent: cd.textLabel || '', textAnchor: cd.textLocation ? P(cd.textLocation) : null, textHeight: cd.textHeight, textRotation: cd.textRotation || 0, textAttachmentPoint: cd.textAttachmentPoint || 1, textDirection: P(cd.direction) };
      }
      default:
        if (k.startsWith('Dimension')) return { ...base(e, 'DIMENSION'), name: nm(e.block), definitionPoint: P(e.definitionPoint), subDefinitionPoint1: e.firstPoint ? P(e.firstPoint) : null, subDefinitionPoint2: e.secondPoint ? P(e.secondPoint) : null, textPoint: P(e.textMiddlePoint), measurement: e.measurement, text: e.text || '<>', textRotation: e.textRotation || 0 };
        return { type: (e.objectName || k).toUpperCase(), layer: nm(e.layer) || '0' };
    }
  } catch (err) { return { type: 'ERROR:' + k, layer: '0' }; }
}

export function fromAcad(doc) {
  const layers = arr(doc.layers).map(l => {
    const c = colorOf(l.color);
    return { name: l.name, colorIndex: c.colorIndex === 256 || c.colorIndex == null ? 7 : c.colorIndex, rgb: c.color, off: l.isOn === false, frozen: !!(l.flags & 1), lineType: nm(l.lineType) };
  });
  const blocks = arr(doc.blockRecords).filter(b => !/^\*(model|paper)_space/i.test(b.name)).map(b => ({ name: b.name, basePoint: P(b.blockEntity?.basePoint), entities: arr(b.entities).map(mapEntity).filter(Boolean) }));
  const ltypes = arr(doc.lineTypes).map(t => ({ name: t.name, pattern: (t.segments || []).map(s => ({ elementLength: s.length })) }));
  const h = doc.header || {};
  const num = k => { try { const v = h[k]; return typeof v === 'number' ? v : undefined; } catch (e) { return undefined; } };
  return {
    header: { INSUNITS: num('insUnits') ?? 0, LTSCALE: num('lineTypeScale') ?? 1, TEXTSIZE: num('textHeightDefault'), DIMASZ: num('dimensionArrowSize'), DIMSCALE: num('dimensionScaleFactor'), PDMODE: num('pointDisplayMode') ?? 0, PDSIZE: num('pointDisplaySize') ?? 0 },
    tables: { LAYER: { entries: layers }, BLOCK_RECORD: { entries: blocks }, LTYPE: { entries: ltypes } },
    entities: arr(doc.modelSpace?.entities).map(mapEntity).filter(Boolean),
  };
}
