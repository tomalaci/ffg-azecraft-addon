// From Simple Fog 1.4.4 (MIT, see LICENSE), itself adapted from Foundry V13's ClockwiseSweepPolygon.

export class RoomSweep extends foundry.canvas.geometry.ClockwiseSweepPolygon {
	_testEdgeInclusion(edge, edgeTypes) {
		const { type, boundaryShapes, useThreshold, wallDirectionMode, externalRadius } = this.config;

		const edgeType = edgeTypes[edge.type];
		const m = edgeType?.mode;
		if ( !m ) return false;
		if ( m === 2 ) return true;

		if ( edge.priority < edgeType.priority ) return false;

		for ( const shape of boundaryShapes ) {
			if ( shape._includeEdge && !shape._includeEdge(edge.a, edge.b) ) return false;
		}

		const isOpenDoor = edge.type === "wall" && edge.object.isOpen;
		if ( (this.config.throughOpenDoors || !isOpenDoor) && edge[type] === CONST.WALL_SENSE_TYPES.NONE ) return false;

		const side = edge.orientPoint(this.origin);
		if ( !side ) return false;

		const wdm = foundry.canvas.geometry.PointSourcePolygon.WALL_DIRECTION_MODES;
		if ( edge.direction && (wallDirectionMode !== wdm.BOTH) ) {
			if ( (wallDirectionMode === wdm.NORMAL) === (side === edge.direction) ) return false;
		}

		if ( useThreshold ) return !edge.applyThreshold(type, this.origin, externalRadius);
		return true;
	}
}
